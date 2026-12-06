import { isNetworkOnline } from '../../infrastructure/device/networkStatus';
import { rostersForClasses } from '../../domain/evaluations/studentRoster';
import { reconcileClassRosters } from '../../domain/evaluations/classRosterSync';
import type { ClassRoster, LessonsData } from '../../types';
import { apiFetch } from '@/infrastructure/device/apiFetch';
import { accountOwner } from '../../domain/auth/accountIdentity';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { computeTeacherSnapshot } from '../../domain/notebook/progression';
import { teacherDeclaredSubjects, teacherDisplayName } from '../../domain/classes/teacherIdentity';
import { toast } from 'sonner';
import {
    clearPendingWork,
    getPendingWork,
    hasPendingWork,
    markClassDirty,
    markClassesListDirty,
    markClassSynced,
    notifyPullApplied,
    readSettingsSyncMeta,
    readSyncMeta,
    subscribe,
    touchSettingsSyncMeta,
    writeSyncMeta,
} from '../../infrastructure/sync/syncBus';
import { useAuth } from './AuthContext';
import { syncText, useSyncErrorReporting, type SyncStatus } from './syncErrorReporting';
import { exceptClasses, mergeCloudNotebook, readSettingsBase, rememberClassBase, rememberSettingsSync } from '../../infrastructure/sync/notebookMergeSync';
import { noteAccountRevision, noteOwnWrite, watchAccountRevision } from '../../infrastructure/sync/revisionWatch';
import { extractSyncableSettings } from '../../infrastructure/sync/syncSettings';
import { effectiveSchedules, normalizeTimetableClock } from '../../domain/calendar/timetable';
import { normalizeEvaluationPolicy } from '../../domain/evaluations/evaluationPolicy';
import { isContentDirection } from '../../domain/notebook/contentDirection';
import { readWorkspaceScope, workspaceIsCurrent } from '../../infrastructure/storage/accountWorkspace';
import { bootstrapStore } from '../../infrastructure/sync/bootstrapStore';
import { notifySyncProgress } from '../../infrastructure/sync/syncBus';
import { measurements, MEASURES } from '../../infrastructure/device/performanceMarks';
import { assignClassColors } from '../../domain/classes/classColors';
import { isForegroundOnline, startForegroundPolling } from '../../infrastructure/device/mobileScheduling';
import { requestSyncPush, retryDelayMs, syncJsonBytes, SyncRequestError, planPushBatches } from '../../infrastructure/sync/syncTransport';
import { PUSH_BATCH_BUDGET_BYTES } from '../../infrastructure/sync/syncProtocol';
import { readLocalSyncSnapshot } from '../../infrastructure/sync/localSnapshot';
import { cloudSyncDelay, CLOUD_SYNC_INTERVAL_MS, touchesSyncableSettings } from '../../infrastructure/sync/settingsPush';
import { readStoredNotebook } from '../../infrastructure/storage/notebookStorage';
import { writeDurably } from '../../infrastructure/storage/safeStorage';
import {
    backupConflictVersion,
    computePullDecisions,
    fetchLessonsBlob,
    mergeRemoteClassList,
    reconcilePulledSettings,
    type ServerClassesBlob,
} from '../../infrastructure/sync/pullHelpers';
import { dequal } from 'dequal';

interface SyncContextValue {
    syncStatus: SyncStatus;
    lastSyncAt: string | null;
    syncNow: () => Promise<void>;
    /** Réveille la file locale sans contourner la cadence cloud. */
    flushPush: () => void;
}

const SyncContext = createContext<SyncContextValue>({ syncStatus: 'idle', lastSyncAt: null, syncNow: async () => {}, flushPush: () => {} });

export const SyncProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
    const { user, status: authStatus } = useAuth();
    const [syncStatus, setSyncStatus] = useState<SyncStatus>('idle');
    const [lastSyncAt, setLastSyncAt] = useState<string | null>(null);
    const debounceRef = useRef<number | null>(null);
    const scheduledPushAtRef = useRef<number | null>(null);
    /** Début du dernier échange cloud, partagé entre push, pull et reprises réseau. */
    const lastCloudRequestAtRef = useRef(0);
    const pushingRef = useRef(false);
    const retryAttemptRef = useRef(0);
    const immediatePushRequestedRef = useRef(false);
    const pushAbortRef = useRef<AbortController | null>(null);
    const pullAbortRef = useRef<AbortController | null>(null);
    const refreshRef = useRef<((options?: { force?: boolean }) => Promise<boolean | void>) | null>(null);
    const authStatusRef = useRef(authStatus);
    authStatusRef.current = authStatus;
    const userRef = useRef(user);
    userRef.current = user;
    const { lastErrorKeyRef, notifySyncError, reportSyncFailure } = useSyncErrorReporting(setSyncStatus);

    const push = useCallback(async (options?: { keepalive?: boolean; force?: boolean }) => {
        const currentUser = userRef.current;
        const scope = readWorkspaceScope();
        if (!currentUser || authStatusRef.current !== 'authenticated' || scope?.owner !== accountOwner(currentUser) || !workspaceIsCurrent(scope) || pushingRef.current || !hasPendingWork()) return;
        const cooldown = cloudSyncDelay(Date.now(), lastCloudRequestAtRef.current);
        if (!options?.force && cooldown > 0) {
            setSyncStatus('pending');
            schedulePush(cooldown);
            return;
        }
        if (!options?.keepalive && !isForegroundOnline()) {
            if (!isNetworkOnline()) setSyncStatus('offline');
            return;
        }

        pullAbortRef.current?.abort();
        const controller = new AbortController();
        pushAbortRef.current = controller;
        const isCurrent = () => !controller.signal.aborted && userRef.current && accountOwner(userRef.current) === accountOwner(currentUser) && workspaceIsCurrent(scope);

        lastCloudRequestAtRef.current = Date.now();
        pushingRef.current = true;
        setSyncStatus('syncing');
        const work = getPendingWork();
        let succeeded = false;
        let requiresPull = false;
        /** Cahiers refusés car le cloud a changé depuis : fusion puis renvoi. */
        const staleIds: string[] = [];
        let settingsStale = false;

        try {
            const local = readLocalSyncSnapshot();
            const { classes, config } = local;
            // schedules toujours re-dérivés de la grille : l'instantané poussé au
            // cron reflète la règle de fusion des créneaux consécutifs, même si
            // le localStorage porte encore d'anciens schedules non normalisés.
            const schedules = effectiveSchedules(config);
            const syncMeta = readSyncMeta();
            const now = new Date().toISOString();
            const settingsMeta = readSettingsSyncMeta();
            const settingsUpdatedAt = settingsMeta.localUpdatedAt ?? now;

            // une seule lecture/migration par classe et par push : le corps du
            // push ET l'instantané réutilisent le même résultat
            const readNotebookCached = (classId: string) => local.notebooks.get(classId) ?? { lessonsData: [] };
            const readLessonsCached = (classId: string): LessonsData => {
                return readNotebookCached(classId).lessonsData;
            };

            const entries = work.dirtyClassIds
                .filter(id => classes.some(c => c.id === id))
                .map(id => {
                    const { lessonsData, contentDirection } = readNotebookCached(id);
                    return {
                        classId: id,
                        lessonsData,
                        contentDirection,
                        updatedAt: syncMeta[id]?.localUpdatedAt ?? now,
                        baseRev: syncMeta[id]?.rev,
                        bytes: syncJsonBytes({ classId: id, lessonsData, contentDirection, updatedAt: syncMeta[id]?.localUpdatedAt ?? now }),
                    };
                });

            /*
             * DÉCOUPAGE EN LOTS : le serveur refuse les corps > ~950 Ko (413).
             * Un push monolithique avec plusieurs gros cahiers (programmes
             * officiels) échouait alors À CHAQUE tentative, c'est la cause
             * du badge « Erreur de synchro » permanent. Chaque lot reste sous
             * ~700 Ko ; un cahier volumineux part seul et est compressé par
             * le transport après vérification de la taille du corps complet.
             * Le planificateur NOMME aussi les cahiers trop gros pour un lot
             * (`oversized`) : leur échec ne doit pas arrêter la file.
             */
            const plan = planPushBatches(entries, PUSH_BATCH_BUDGET_BYTES);
            const batches = plan.batches;
            const oversizedIds = new Set(plan.oversized.map(entry => entry.classId));

            const snapshot = computeTeacherSnapshot(
                currentUser,
                classes,
                schedules,
                config.notificationSettings,
                readLessonsCached,
                config.absences,
                config.schoolYearStart,
                config.applicationLocale ?? 'ar',
                /*
                 * Le nom d'usage et les matières déclarées suivent le compte :
                 * une modification du profil se retrouve donc dans la fiche de
                 * la direction au prochain envoi, sans écran intermédiaire.
                 */
                {
                    displayName: teacherDisplayName(config.defaultTeacherName, currentUser),
                    subjects: teacherDeclaredSubjects(config.selectedSubjects),
                },
            );

            const pushedIds: string[] = [];
            let serverTime: string | null = null;
            let pushedSettingsAt: string | null = null;
            let pushedSettingsRev: number | undefined;
            let failure: { status: number; message?: string; code?: string; retryAfter?: string | null; firstBatch: boolean } | null = null;
            /** La file a continué malgré un cahier trop gros : ce n'est pas une panne de compte. */
            let blockedByOversized = false;

            for (let i = 0; i < batches.length; i++) {
                if (!isCurrent()) return;
                const isFirst = i === 0;
                const includeSettings = isFirst && work.classesListDirty;
                let data: { serverTime?: string; acceptedClassIds?: string[]; settingsAccepted?: boolean; classRosters?: Record<string, ClassRoster>;
                    classMeta?: Record<string, { rev?: number }>; staleClassIds?: string[]; settingsRev?: number; settingsStale?: boolean; revision?: string; previousRevision?: string };
                try {
                    data = await requestSyncPush({
                        classes, schedules, timetable: config.timetable ?? [],
                        settings: includeSettings ? extractSyncableSettings(config) : undefined,
                        settingsUpdatedAt: includeSettings ? settingsUpdatedAt : undefined,
                        settingsBaseRev: includeSettings ? settingsMeta.rev : undefined,
                        deletedClasses: isFirst ? work.deletedClasses : [],
                        deletedClassIds: isFirst ? work.deletedClassIds : [],
                        lessons: batches[i].map(({ classId, lessonsData, contentDirection, updatedAt, baseRev }) => ({ classId, lessonsData, contentDirection, updatedAt, baseRev })),
                        snapshot: isFirst ? snapshot : undefined,
                    }, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json', 'X-Workspace-Owner': accountOwner(currentUser) },
                        signal: controller.signal,
                        credentials: 'same-origin',
                        // keepalive : la requête survit à la fermeture de la page (flush
                        // pagehide). Limite ~64 Ko : au-delà le fetch rejette et le
                        // travail en attente sera resynchronisé au prochain démarrage.
                        keepalive: options?.keepalive === true,
                    });

                } catch (error) {
                    if (!isCurrent()) return;
                    const networkError = error instanceof SyncRequestError ? error
                        : error instanceof TypeError ? new SyncRequestError('Connexion interrompue.')
                        : error instanceof SyntaxError ? new SyncRequestError('Réponse serveur invalide.', 502) : null;
                    if (!networkError) throw error;
                    /*
                     * UN CAHIER TROP GROS NE BLOQUE PAS LE COMPTE : seul dans son lot,
                     * il ne peut être refusé que POUR LUI-MÊME (au-delà du budget de
                     * lot, ou de l'enveloppe du transport après compression). Sa copie
                     * locale reste, son travail reste en attente, et la file continue :
                     * les classes suivantes montent au cloud. Le professeur est prévenu
                     * une fois, en nommant la classe : c'est un contenu à répartir, pas
                     * une panne de synchronisation.
                     *
                     * Toute autre panne (réseau, serveur, conflit, lot de plusieurs
                     * classes) arrête la file : enchaîner des requêtes vouées à l'échec
                     * ne ferait que la retarder.
                     */
                    if (networkError.status === 413 && batches[i].length === 1) {
                        blockedByOversized = true;
                        const tooBig = batches[i][0];
                        const name = classes.find(c => c.id === tooBig.classId)?.name ?? tooBig.classId;
                        // Une classe déjà nommée par le planificateur mérite le message
                        // précis (répartir son contenu) ; sinon on garde le message
                        // générique de taille, enrichi du nom de la classe.
                        const known = oversizedIds.has(tooBig.classId);
                        notifySyncError(413, syncText(known ? 'sync.classTooLarge' : 'sync.tooLarge', { name }));
                        continue;
                    }
                    if (!failure) {
                        failure = { status: networkError.status, message: networkError.message, code: networkError.code,
                            retryAfter: networkError.retryAfter, firstBatch: isFirst };
                    }
                    break;
                }
                if (!isCurrent()) return;
                if (data.classRosters) {
                    // Do not turn a malformed local configuration into an empty one on acknowledgement.
                    const snapshot = readLocalSyncSnapshot(localStorage, { includeNotebooks: false });
                    const latest = snapshot.config;
                    const classRosters = rostersForClasses(reconcileClassRosters(latest.classRosters, data.classRosters), snapshot.classes.map(item => item.id));
                    if (!dequal(latest.classRosters ?? {}, classRosters)) {
                        writeDurably('appConfig_v1', JSON.stringify({ ...latest, classRosters }));
                        notifyPullApplied();
                    }
                }
                if (typeof data.serverTime === 'string') serverTime = data.serverTime;
                noteOwnWrite(data.previousRevision, data.revision);
                if (includeSettings && data.settingsAccepted !== false) { pushedSettingsAt = settingsUpdatedAt; pushedSettingsRev = data.settingsRev; }
                if (includeSettings && data.settingsAccepted === false) requiresPull = true;
                if (includeSettings && data.settingsStale) settingsStale = true;
                for (const entry of batches[i]) {
                    // Refusé car fondé sur une révision dépassée : reste à envoyer, fusion d'abord.
                    if (data.staleClassIds?.includes(entry.classId)) { staleIds.push(entry.classId); continue; }
                    pushedIds.push(entry.classId);
                    // point de synchro commun local/cloud : ancêtre des prochaines fusions
                    if (!data.acceptedClassIds || data.acceptedClassIds.includes(entry.classId)) {
                        const rev = data.classMeta?.[entry.classId]?.rev;
                        markClassSynced(entry.classId, entry.updatedAt, rev);
                        if (rev !== undefined) rememberClassBase(accountOwner(currentUser), entry.classId, entry);
                    } else {
                        // An authoritative admin import rejected this older payload.
                        // Keep a recovery copy even on a device never synced before.
                        backupConflictVersion(entry.classId, entry.lessonsData, 'local');
                        requiresPull = true;
                    }
                }
            }

            if (!isCurrent()) return;
            const pushedSettings = work.classesListDirty ? extractSyncableSettings(config) : undefined;
            if (!failure && !blockedByOversized) {
                if (pushedSettingsAt) rememberSettingsSync(accountOwner(currentUser), pushedSettingsAt, pushedSettingsRev, pushedSettings);
                clearPendingWork(exceptClasses(work, staleIds));
                lastErrorKeyRef.current = null;
                retryAttemptRef.current = 0;
                setLastSyncAt(serverTime ?? new Date().toISOString());
                setSyncStatus(hasPendingWork() || requiresPull ? 'pending' : 'synced');
                succeeded = true;
                return;
            }

            if (!failure) {
                /*
                 * File poursuivie malgré un cahier trop gros : tout ce qui pouvait
                 * monter est monté. Le cahier écarté doit rester EN ATTENTE — un
                 * nettoyage complet le marquerait « synchronisé » alors que rien de
                 * lui n'a rejoint le cloud.
                 */
                if (pushedSettingsAt) rememberSettingsSync(accountOwner(currentUser), pushedSettingsAt, pushedSettingsRev, pushedSettings);
                retryAttemptRef.current = 0;
                setLastSyncAt(serverTime ?? new Date().toISOString());
            }

            // échec partiel — ou cahier écarté : ne nettoyer QUE ce qui est réellement parti
            const firstBatchFailed = failure?.firstBatch === true;
            if (!firstBatchFailed || pushedIds.length > 0) {
                const pushedVersions: Record<string, number> = {};
                for (const id of pushedIds) {
                    const version = work.dirtyClassVersions[id];
                    if (version !== undefined) pushedVersions[id] = version;
                }
                clearPendingWork({
                    ...work,
                    dirtyClassIds: pushedIds,
                    dirtyClassVersions: pushedVersions,
                    // liste/settings/suppressions portées par le 1er lot
                    listVersion: firstBatchFailed ? 0 : work.listVersion,
                    deletedClassIds: firstBatchFailed ? [] : work.deletedClassIds,
                    deletedClasses: firstBatchFailed ? [] : work.deletedClasses,
                });
            }
            /*
             * Un cahier trop gros laisse le travail EN ATTENTE, il ne met pas le
             * compte en erreur : tout ce qui pouvait monter est monté. Le professeur
             * est prévenu une fois (message nommant la classe) et l'état reste
             * « en attente », honnête sur ce qui n'a pas encore rejoint le cloud.
             */
            setSyncStatus(!failure ? 'pending' : failure.status === 0 ? 'offline' : 'error');
            if (failure && failure.status !== 0 && failure.code !== 'WRITE_CONFLICT') notifySyncError(failure.status, failure.message);
            // Bounded jitter and Retry-After avoid synchronized retries and preserve dirty work.
            if (failure && (failure.status === 0 || failure.status === 408 || failure.status >= 500 || failure.status === 429 || failure.code === 'WRITE_CONFLICT')) {
                const delay = Math.max(CLOUD_SYNC_INTERVAL_MS, retryDelayMs(retryAttemptRef.current++, failure.retryAfter));
                if (debounceRef.current !== null) window.clearTimeout(debounceRef.current);
                scheduledPushAtRef.current = Date.now() + delay;
                debounceRef.current = window.setTimeout(() => {
                    debounceRef.current = null;
                    scheduledPushAtRef.current = null;
                    void push();
                }, delay);
            }
        } catch (error) {
            if (!isCurrent()) return;
            reportSyncFailure(error);
        } finally {
            if (pushAbortRef.current === controller) {
                pushingRef.current = false;
                pushAbortRef.current = null;
                const repeatImmediately = immediatePushRequestedRef.current;
                immediatePushRequestedRef.current = false;
                // Explicitly requested follow-up work remains immediate; ordinary
                // edits are already queued at the next cloud cadence.
                if (repeatImmediately && succeeded && isCurrent() && hasPendingWork()) {
                    if (debounceRef.current !== null) window.clearTimeout(debounceRef.current);
                    scheduledPushAtRef.current = Date.now();
                    debounceRef.current = window.setTimeout(() => {
                        debounceRef.current = null;
                        scheduledPushAtRef.current = null;
                        void push({ force: true });
                    }, 0);
                } else if ((staleIds.length > 0 || settingsStale) && isCurrent() && !options?.keepalive) {
                    // Le cloud a changé : rapatrier et fusionner tout de suite, puis renvoyer.
                    window.setTimeout(() => { if (isCurrent()) void refreshRef.current?.({ force: true }); }, 0);
                } else if (requiresPull && succeeded && isCurrent() && !hasPendingWork() && !options?.keepalive) {
                    // Reconcile rejected older imports/settings before claiming that
                    // local content is identical to the authoritative cloud version.
                    window.setTimeout(() => { if (isCurrent()) void refreshRef.current?.(); }, CLOUD_SYNC_INTERVAL_MS);
                }
            }
        }
    }, [reportSyncFailure]);

    useEffect(() => {
        lastCloudRequestAtRef.current = 0;
        return () => {
            pushAbortRef.current?.abort();
            pushingRef.current = false;
            immediatePushRequestedRef.current = false;
            if (debounceRef.current !== null) window.clearTimeout(debounceRef.current);
        };
    }, [authStatus, user?.id, user?.phone]);

    const schedulePush = useCallback(
        (delayMs: number = CLOUD_SYNC_INTERVAL_MS) => {
            const now = Date.now();
            const delay = Math.max(delayMs, cloudSyncDelay(now, lastCloudRequestAtRef.current));
            const targetAt = now + delay;
            // Keep the earliest queued cloud cycle; later edits join that batch.
            if (debounceRef.current !== null && scheduledPushAtRef.current !== null && scheduledPushAtRef.current <= targetAt) {
                return;
            }
            if (debounceRef.current !== null) window.clearTimeout(debounceRef.current);
            scheduledPushAtRef.current = targetAt;
            debounceRef.current = window.setTimeout(() => {
                debounceRef.current = null;
                scheduledPushAtRef.current = null;
                void push();
            }, delay);
        },
        [push]
    );

    const syncNow = useCallback(() => {
        if (debounceRef.current !== null) {
            window.clearTimeout(debounceRef.current);
            debounceRef.current = null;
            scheduledPushAtRef.current = null;
        }
        if (pushingRef.current) {
            immediatePushRequestedRef.current = true;
            return Promise.resolve();
        }
        return hasPendingWork() ? push({ force: true }) : Promise.resolve(refreshRef.current?.({ force: true })).then(() => {});
    }, [push]);

    /**
     * Réveille la file locale à la prochaine fenêtre cloud, sans contourner la cadence.
     */
    const flushPush = useCallback(() => {
        if (!hasPendingWork()) return;
        schedulePush(0);
    }, [schedulePush]);

    // Pull initial + diffusion continue. Aucun chevauchement ; une saisie ou
    // un push invalide la réponse en vol avant qu'elle touche le stockage local.
    useEffect(() => {
        if (authStatus !== 'authenticated' || !user) return;
        let cancelled = false;
        const scope = readWorkspaceScope();
        if (scope?.owner !== accountOwner(user) || !workspaceIsCurrent(scope)) return;
        let inFlight = false;
        let associationOffered = false;
        const unsubscribeDirty = subscribe('dirty', () => pullAbortRef.current?.abort());
        const refresh = async (options?: { force?: boolean }) => {
            if (cancelled || inFlight || pushingRef.current || !isForegroundOnline()) return;
            if (!options?.force && lastCloudRequestAtRef.current > 0
                && cloudSyncDelay(Date.now(), lastCloudRequestAtRef.current) > 0) return true;
            inFlight = true;
            const controller = new AbortController();
            pullAbortRef.current = controller;
            let timedOut = false;
            const timeout = window.setTimeout(() => { timedOut = true; controller.abort(); }, 30_000);
            const isCurrent = () => !cancelled && !controller.signal.aborted && !pushingRef.current && workspaceIsCurrent(scope);
            setSyncStatus('syncing');
            measurements.start(MEASURES.syncStart);
            measurements.start(MEASURES.syncTimetable);
            measurements.start(MEASURES.syncClasses);
            notifySyncProgress({ state: 'pulling', total: 0, done: 0, classId: null });
            try {
                lastCloudRequestAtRef.current = Date.now();
                const response = await apiFetch('/api/sync', { credentials: 'same-origin', headers: { 'X-Workspace-Owner': accountOwner(user) }, signal: controller.signal });
                if (!response.ok) {
                    if (isCurrent()) {
                        setSyncStatus('error');
                        notifySyncError(response.status);
                    }
                    return false;
                }
                const server = (await response.json()) as ServerClassesBlob;
                const settingsBase = await readSettingsBase(accountOwner(user));
                if (!isCurrent()) return;
                noteAccountRevision(server.revision);

                const local = readLocalSyncSnapshot(localStorage, { includeNotebooks: false });
                const { classes: localClasses, config: localConfig } = local;
                const syncMeta = readSyncMeta();

                const remoteDeletedIds = new Set(Object.keys(server.deletedClasses ?? {}));
                const pendingDeletedIds = new Set(getPendingWork().deletedClassIds);
                const deletedIds = new Set([...remoteDeletedIds, ...pendingDeletedIds]);
                const localVisibleClasses = localClasses.filter(classInfo => !deletedIds.has(classInfo.id));

                const queuedClassIds = new Set(getPendingWork().dirtyClassIds);
                const needsAssociation = localVisibleClasses.some(classInfo => !queuedClassIds.has(classInfo.id) && !syncMeta[classInfo.id]?.lastSyncedAt);
                if ((server.classes?.length ?? 0) === 0 && remoteDeletedIds.size === 0 && needsAssociation) {
                    // Refusing notebook association must not disable the admin clock or policy.
                    if (server.timetableClock !== undefined || server.evaluationPolicy !== undefined) {
                        const config = localConfig;
                        const timetableClock = server.timetableClock !== undefined ? normalizeTimetableClock(server.timetableClock) : config.timetableClock;
                        const evaluationPolicy = server.evaluationPolicy !== undefined ? normalizeEvaluationPolicy(server.evaluationPolicy) : config.evaluationPolicy;
                        if (!dequal(config.timetableClock, timetableClock) || !dequal(config.evaluationPolicy, evaluationPolicy)) {
                            writeDurably('appConfig_v1', JSON.stringify({ ...config, timetableClock, evaluationPolicy }));
                            notifyPullApplied();
                        }
                    }
                    // Première association : des cahiers locaux existent mais le
                    // cloud est vide. Les créations explicitement mises en file
                    // (dont l'essai conservé à l'inscription) sont déjà autorisées.
                    // Proposition NON bloquante pour les autres cahiers locaux.
                    // L'application conseille, le professeur décide et rien n'est interrompu.
                    setSyncStatus('idle');
                    notifySyncProgress({ state: 'idle', total: 0, done: 0, classId: null });
                    if (!associationOffered) toast.info(
                        syncText('sync.localNotLinked', { count: localClasses.length }),
                        {
                            duration: 15_000,
                            action: {
                                label: syncText('sync.linkAction'),
                                onClick: () => {
                                    if (cancelled || !workspaceIsCurrent(scope)) return;
                                    localClasses.forEach(c => markClassDirty(c.id));
                                    markClassesListDirty();
                                    schedulePush(500);
                                },
                            },
                        }
                    );
                    associationOffered = true;
                    return;
                }

                const {
                    mergedClasses,
                    localChanged: initialClassesChanged,
                    metadataNeedsPush,
                } = mergeRemoteClassList(localVisibleClasses, localClasses.length, server);
                let localChanged = initialClassesChanged;
                const conflictNames: string[] = [];
                const commits: Array<() => void> = [];

                // Un tombstone cloud est définitif pour cet identifiant. On
                // retire également la copie locale des cours et ses métadonnées
                // avant toute décision de fusion.
                for (const classId of deletedIds) {
                    commits.push(() => {
                        try { localStorage.removeItem(`classData_v1_${classId}`); } catch { /* stockage indisponible */ }
                        try { localStorage.removeItem(`editJournal_v1_${classId}`); } catch { /* stockage indisponible */ }
                        try { localStorage.removeItem(`printMeta_v1_${classId}`); } catch { /* stockage indisponible */ }
                        try { localStorage.removeItem(`editor_actions_ignored_v1_${classId}`); } catch { /* stockage indisponible */ }
                    });
                    if (syncMeta[classId]) {
                        delete syncMeta[classId];
                        localChanged = true;
                    }
                }

                // ── Phase 1 : décisions (synchrone, LWW + détection de conflit) ──
                const decisions = computePullDecisions(
                    server,
                    mergedClasses,
                    deletedIds,
                    syncMeta,
                    queuedClassIds,
                );

                // Only validate notebooks about to be replaced/backed up. An unchanged
                // pull never reparses every course; the strict reader shares the bounded cache.
                for (const decision of decisions) {
                    if (decision.localIndex !== -1 && (decision.serverIsNewer || decision.conflict)) {
                        local.notebooks.set(decision.serverClass.id, readStoredNotebook(decision.serverClass.id));
                    }
                }

                // ── Phase 2 : exécution en parallèle (un aller-retour par classe) ──
                // Avancement publié pour l'interface : chaque cahier rapatrié fait
                // avancer la préparation, sans écran bloquant. La règle de sûreté
                // reste intacte (aucune écriture avant la fin des lectures).
                const notebookTotal = decisions.filter(decision => decision.action === 'apply' && (decision.localIndex === -1 || decision.serverIsNewer)).length;
                let notebooksDone = 0;
                await Promise.all(decisions.map(async ({ serverClass, serverUpdatedAt, localIndex, action, conflict, serverIsNewer }) => {
                    if (!isCurrent()) return;
                    if (action === 'apply') {
                        // le cloud va remplacer le local : archiver la version locale perdante
                        if (conflict) {
                            commits.push(() => backupConflictVersion(serverClass.id, local.notebooks.get(serverClass.id)?.lessonsData ?? [], 'local'));
                            conflictNames.push(serverClass.name);
                        }
                        // Les champs d'une classe administrée doivent se mettre à jour
                        // même lorsqu'une saisie de cours locale est plus récente. Dans
                        // ce cas, on conserve le cahier local et on applique seulement
                        // ses métadonnées (nom, matière, cycle).
                        const shouldFetchLessons = localIndex === -1 || serverIsNewer;
                        const blob = shouldFetchLessons ? await fetchLessonsBlob(serverClass.id, accountOwner(user), controller.signal) : null;
                        if (!isCurrent()) return;
                        if (shouldFetchLessons && serverUpdatedAt && !blob) throw new SyncRequestError('Le cahier cloud est momentanément indisponible. Réessayez la synchronisation.', 502);
                        if (blob) {
                            const contentDirection = isContentDirection(blob.contentDirection)
                                ? blob.contentDirection
                                : undefined;
                            commits.push(() => {
                                writeDurably(`classData_v1_${serverClass.id}`, JSON.stringify({ lessonsData: blob.lessonsData ?? [], ...(contentDirection ? { contentDirection } : {}) }));
                                if (blob.rev !== undefined) rememberClassBase(accountOwner(user), serverClass.id, blob);
                            });
                            const syncedAt = blob.updatedAt ?? serverUpdatedAt ?? new Date().toISOString();
                            syncMeta[serverClass.id] = { localUpdatedAt: syncedAt, lastSyncedAt: syncedAt, ...(blob.rev !== undefined ? { rev: blob.rev } : {}) };
                            localChanged = true;
                            notebooksDone += 1;
                            notifySyncProgress({ state: 'notebooks', total: notebookTotal, done: notebooksDone, classId: serverClass.id });
                        }
                        if (localIndex === -1) {
                            mergedClasses.push(serverClass);
                        }
                        if (localIndex === -1 || !dequal(mergedClasses[localIndex], localClasses.find(c => c.id === serverClass.id))) localChanged = true;
                    } else if (action === 'merge') {
                        // Modifié ici ET ailleurs : fusion à trois voies, puis renvoi sur la révision lue.
                        const merge = await mergeCloudNotebook(serverClass.id, accountOwner(user), local.notebooks.get(serverClass.id) ?? readStoredNotebook(serverClass.id), syncMeta[serverClass.id]?.localUpdatedAt, controller.signal);
                        if (!isCurrent()) return;
                        if (merge) { commits.push(() => merge.commit(syncMeta)); localChanged = true; } else commits.push(() => markClassDirty(serverClass.id));
                        if (merge?.conflicts) conflictNames.push(serverClass.name);
                    } else if (action === 'requeue') {
                        // le local va écraser le cloud au prochain push : archiver la version cloud perdante
                        if (conflict) {
                            const blob = await fetchLessonsBlob(serverClass.id, accountOwner(user), controller.signal);
                            if (!isCurrent()) return;
                            if (blob) commits.push(() => backupConflictVersion(serverClass.id, blob.lessonsData ?? [], 'cloud'));
                            conflictNames.push(serverClass.name);
                        }
                        commits.push(() => markClassDirty(serverClass.id));
                    }
                }));
                if (!isCurrent()) return;
                // No await below this point: user edits cannot interleave with commit.
                for (const commit of commits) commit();

                if (conflictNames.length > 0) {
                    toast.warning(
                        conflictNames.length === 1
                            ? syncText('sync.conflictOne', { name: conflictNames[0] })
                            : syncText('sync.conflictMany', {
                                count: conflictNames.length,
                                names: `${conflictNames.slice(0, 3).join(', ')}${conflictNames.length > 3 ? '…' : ''}`,
                            }),
                        { duration: 10000 }
                    );
                }

                // classes locales inconnues du serveur → à pousser
                for (const localClass of localClasses) {
                    if (!deletedIds.has(localClass.id) && !(server.classes ?? []).some(c => c.id === localClass.id)) {
                        markClassDirty(localClass.id);
                        markClassesListDirty();
                    }
                }

                /*
                 * Réglages du professeur (emploi du temps, devoirs, absences,
                 * matières, préférences…) : sur un APPAREIL NEUF (aucun réglage
                 * local), on restaure l'ensemble depuis le cloud. Sinon on
                 * respecte les réglages locaux (l'état push reste par appareil).
                 */
                const reconciledSettings = reconcilePulledSettings(
                    localConfig,
                    server,
                    deletedIds,
                    readSettingsSyncMeta(),
                    mergedClasses,
                    classId => readStoredNotebook(classId).lessonsData,
                    settingsBase,
                );
                let { nextConfig, configChanged } = reconciledSettings;
                const { appliedSettingsAt, appliedSettingsRev, settingsNeedPush } = reconciledSettings;

                // L'horloge de la direction n'entre jamais dans le LWW des
                // préférences professeur : elle est autoritaire et ne repart
                // pas dans un push utilisateur.
                if (server.timetableClock !== undefined) {
                    const timetableClock = normalizeTimetableClock(server.timetableClock);
                    if (!dequal(nextConfig.timetableClock, timetableClock)) {
                        nextConfig = { ...nextConfig, timetableClock };
                        configChanged = true;
                    }
                }
                // La politique du contrôle continu suit le même circuit : autoritaire, hors du LWW
                // des préférences, et absente de SYNCABLE_KEYS donc jamais renvoyée.
                if (server.evaluationPolicy !== undefined) {
                    const evaluationPolicy = normalizeEvaluationPolicy(server.evaluationPolicy);
                    if (!dequal(nextConfig.evaluationPolicy, evaluationPolicy)) {
                        nextConfig = { ...nextConfig, evaluationPolicy };
                        configChanged = true;
                    }
                }

                if (configChanged) {
                    // A failed local write must not acknowledge a cloud version.
                    writeDurably('appConfig_v1', JSON.stringify(nextConfig));
                    localChanged = true;
                }
                if (appliedSettingsAt) rememberSettingsSync(accountOwner(user), appliedSettingsAt, appliedSettingsRev, server.settings);
                if (settingsNeedPush) { touchSettingsSyncMeta(); markClassesListDirty(); }
                // Réglages et emploi du temps appliqués : première étape du
                // premier chargement (voir domain/sync/bootstrapProgress).
                bootstrapStore.markTimetable();
                measurements.end(MEASURES.syncTimetable);

                const coloredClasses = assignClassColors(mergedClasses);
                if (coloredClasses.some((item, index) => item.color !== mergedClasses[index].color)) {
                    localChanged = true;
                    markClassesListDirty();
                }
                if (localChanged) {
                    writeDurably('classManager_v1', JSON.stringify(coloredClasses));
                    writeSyncMeta(syncMeta);
                    notifyPullApplied();
                }
                // La liste des classes est écrite : le premier chargement est
                // complet même si rien n'avait changé localement.
                bootstrapStore.markClasses();
                measurements.end(MEASURES.syncClasses);
                measurements.end(MEASURES.syncStart);
                notifySyncProgress({ state: 'ready', total: coloredClasses.length, done: 0, classId: null });

                setLastSyncAt(server.updatedAt || null);
                if (metadataNeedsPush) markClassesListDirty();
                if (hasPendingWork()) {
                    setSyncStatus('pending');
                    schedulePush(500);
                } else {
                    setSyncStatus('synced');
                }
                return true;
            } catch (error) {
                if (isCurrent()) {
                    notifySyncProgress({ state: 'failed' });
                    reportSyncFailure(error);
                }
                return controller.signal.aborted ? undefined : false;
            } finally {
                window.clearTimeout(timeout);
                if (pullAbortRef.current === controller) pullAbortRef.current = null;
                inFlight = false;
                if (!cancelled && workspaceIsCurrent(scope) && !pushingRef.current && controller.signal.aborted) {
                    setSyncStatus(hasPendingWork() ? 'pending' : timedOut ? 'offline' : 'idle');
                }
            }
        };
        refreshRef.current = refresh;
        const stopPolling = startForegroundPolling(refresh, {
            interval: CLOUD_SYNC_INTERVAL_MS,
            minIntervalBetweenRuns: CLOUD_SYNC_INTERVAL_MS,
            getLastRunAt: () => lastCloudRequestAtRef.current,
            onInactive: () => pullAbortRef.current?.abort(),
        });
        // Un autre appareil a écrit : rapatriement immédiat, sans attendre la cadence.
        const stopWatching = watchAccountRevision(accountOwner(user), () => void refreshRef.current?.({ force: true }));

        return () => {
            if (refreshRef.current === refresh) refreshRef.current = null;
            cancelled = true;
            pullAbortRef.current?.abort();
            unsubscribeDirty();
            stopPolling();
            stopWatching();
        };
    }, [authStatus, user, schedulePush, reportSyncFailure]);

    // ── Déclencheurs : événements dirty, retour en ligne, fermeture ─────────
    useEffect(() => {
        if (authStatus !== 'authenticated') return;

        const unsubscribeDirty = subscribe('dirty', () => {
            setSyncStatus(current => (current === 'syncing' ? current : 'pending'));
            schedulePush(cloudSyncDelay(Date.now(), lastCloudRequestAtRef.current));
        });

        /*
         * Emploi du temps : une case modifiée change les séances de la journée
         * (ouverture automatique, rappels, repère « en cours »). L'envoi part donc
         * tout de suite, avec un plafond qui absorbe une rafale d'édition.
         */
        const unsubscribeConfig = subscribe('config-changed', (_source, keys) => {
            if (!touchesSyncableSettings(keys)) return;
            schedulePush(cloudSyncDelay(Date.now(), lastCloudRequestAtRef.current));
        });
        const unsubscribeClasses = subscribe('classes-changed', () => {
            if (getPendingWork().classesListDirty) schedulePush(cloudSyncDelay(Date.now(), lastCloudRequestAtRef.current));
        });

        const handleOnline = () => {
            if (isForegroundOnline() && hasPendingWork()) schedulePush(cloudSyncDelay(Date.now(), lastCloudRequestAtRef.current));
        };

        const flush = () => {
            if (!hasPendingWork() || document.visibilityState !== 'hidden') return;
            // best-effort : keepalive est limité à ~64 Ko, un gros cahier sera
            // resynchronisé au prochain démarrage grâce à syncMeta_v1 (LWW).
            void push({ keepalive: true });
        };

        window.addEventListener('online', handleOnline);
        document.addEventListener('visibilitychange', handleOnline);
        document.addEventListener('visibilitychange', flush);
        window.addEventListener('pagehide', flush);
        return () => {
            unsubscribeDirty();
            unsubscribeConfig();
            unsubscribeClasses();
            window.removeEventListener('online', handleOnline);
            document.removeEventListener('visibilitychange', handleOnline);
            document.removeEventListener('visibilitychange', flush);
            window.removeEventListener('pagehide', flush);
            if (debounceRef.current !== null) window.clearTimeout(debounceRef.current);
            scheduledPushAtRef.current = null;
        };
    }, [authStatus, schedulePush, push]);

    const value = useMemo(
        () => ({ syncStatus, lastSyncAt, syncNow, flushPush }),
        [flushPush, lastSyncAt, syncNow, syncStatus]
    );

    return <SyncContext.Provider value={value}>{children}</SyncContext.Provider>;
};

export const useSync = (): SyncContextValue => useContext(SyncContext);
