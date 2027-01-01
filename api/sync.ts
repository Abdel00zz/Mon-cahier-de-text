import { acceptRosterEdits } from '../src/domain/evaluations/classRosterSync.js';
import type { ClassRoster } from '../src/types/index.js';
import { ApiRequest, ApiResponse, HttpError, getQueryParam, sendError } from './_lib/http.js';
import { getRedis, KEYS } from './_lib/redis.js';
import { beginAccountWrite, readAccountRevision, replayOnConflict } from './_lib/atomicWrite.js';
import { acceptsWrite, baseRevisionOf, revisionOf } from '../src/domain/sync/revisions.js';
import { assertValidClasses, assertValidLessonsPayload, assertValidSyncSettings, assertValidTeacherSnapshot, assertValidTimetable } from './_lib/validate.js';
import { decodeSyncPayload } from './_lib/syncPayload.js';
import { MAX_SYNC_EXPANDED_BYTES, SYNC_ENCODING } from '../src/infrastructure/sync/syncProtocol.js';
import { requireUser } from './_lib/auth.js';
import { assertWorkspaceOwner } from './_lib/workspaceOwner.js';
import type { ClassInfo, ClassSchedule, ContentDirection, EvaluationPolicy, EvaluationPolicyAssignment, LessonsData, TeacherSnapshot, TimetableClockAssignment, TimetableClockPolicy, TimetableEntry } from '../src/types/index.js';
import { normalizeEvaluationAssignment, normalizeEvaluationPolicy, resolveEvaluationPolicy } from '../src/domain/evaluations/evaluationPolicy.js';
import { mergeClassMetadata } from '../src/domain/classes/classMetadata.js';
import { assignClassColors } from '../src/domain/classes/classColors.js';
import { mergeAdminAssessmentDates } from '../src/infrastructure/sync/syncSettings.js';
import { mergePedagogicalDocuments } from '../src/domain/evaluations/documentSync.js';
import { mergePrintHistory } from '../src/domain/notebook/printHistory.js';
import { DEFAULT_TIMETABLE_CLOCK, resolveTimetableClock } from '../src/domain/calendar/timetable.js';

interface ClassesBlob {
    classes: ClassInfo[];
    schedules: ClassSchedule[];
    timetable: TimetableEntry[];
    /** réglages du professeur synchronisés (blob opaque, voir utils/syncSettings) */
    settings?: Record<string, unknown>;
    settingsUpdatedAt?: string;
    /** Révision des réglages, incrémentée à chaque écriture acceptée (voir domain/sync/revisions). */
    settingsRev?: number;
    classMeta: Record<string, { updatedAt: string; rev?: number }>;
    /** Les champs imposés par la direction ne peuvent pas être écrasés par un appareil non synchronisé. */
    adminClassOverrides?: Record<string, ClassInfo>;
    adminLessonsUpdatedAt?: Record<string, string>;
    /** Dates de devoirs imposées par la direction, protégées jusqu'à un réglage plus récent du professeur. */
    adminAssessmentDatesUpdatedAt?: Record<string, string>;
    /** Tombstones durables : un client ancien ne peut pas recréer une classe supprimée. */
    deletedClasses?: Record<string, { deletedAt: string }>;
    updatedAt: string;
}

interface LessonsBlob {
    lessonsData: LessonsData;
    contentDirection?: ContentDirection;
    updatedAt: string;
    rev?: number;
}

interface SyncPushBody {
    classes?: ClassInfo[];
    schedules?: ClassSchedule[];
    timetable?: TimetableEntry[];
    settings?: Record<string, unknown>;
    settingsUpdatedAt?: string;
    /** Révision des réglages sur laquelle l'appareil a travaillé. */
    settingsBaseRev?: number;
    deletedClassIds?: string[];
    deletedClasses?: Array<{ id?: unknown; deletedAt?: unknown }> | Record<string, { deletedAt?: unknown }>;
    lessons?: { classId: string; lessonsData: LessonsData; contentDirection?: ContentDirection; updatedAt: string; baseRev?: number }[];
    snapshot?: TeacherSnapshot;
}

const EMPTY_BLOB: ClassesBlob = { classes: [], schedules: [], timetable: [], settings: {}, settingsUpdatedAt: '', classMeta: {}, deletedClasses: {}, updatedAt: '' };

const isTimestamp = (value: unknown): value is string =>
    typeof value === 'string' && !Number.isNaN(Date.parse(value));

/** Accepte l'ancien tableau d'identifiants et le nouveau format horodaté. */
const readDeletedClasses = (body: SyncPushBody, now: string): Record<string, { deletedAt: string }> => {
    const deleted: Record<string, { deletedAt: string }> = {};
    const add = (id: unknown, deletedAt: unknown) => {
        if (typeof id !== 'string' || !id) return;
        deleted[id] = { deletedAt: isTimestamp(deletedAt) && deletedAt !== new Date(0).toISOString() ? deletedAt : now };
    };

    for (const id of body.deletedClassIds ?? []) add(id, now);
    if (Array.isArray(body.deletedClasses)) {
        for (const entry of body.deletedClasses) add(entry?.id, entry?.deletedAt);
    } else if (body.deletedClasses && typeof body.deletedClasses === 'object') {
        for (const [id, value] of Object.entries(body.deletedClasses)) add(id, value?.deletedAt);
    }
    return deleted;
};

const sanitizeSettings = (settings: Record<string, unknown>, deletedIds: Set<string>): Record<string, unknown> => {
    const cleaned = { ...settings };
    for (const key of ['schedules', 'timetable']) {
        if (Array.isArray(cleaned[key])) {
            cleaned[key] = cleaned[key].filter(entry =>
                !entry || typeof entry !== 'object' || !deletedIds.has((entry as { classId?: unknown }).classId as string)
            );
        }
    }
    for (const key of ['sessionRemarkOverrides', 'assessmentDates', 'assessmentAbsences', 'assessmentDocuments', 'assessmentParticipants', 'classRosters', 'pedagogicalEvents', 'manualAssessments', 'removedAssessments', 'assessmentOrder']) {
        if (cleaned[key] && typeof cleaned[key] === 'object' && !Array.isArray(cleaned[key])) {
            const records = { ...(cleaned[key] as Record<string, unknown>) };
            for (const classId of deletedIds) delete records[classId];
            cleaned[key] = records;
        }
    }
    if (Array.isArray(cleaned.dashboardClassOrder)) {
        cleaned.dashboardClassOrder = cleaned.dashboardClassOrder.filter(id => typeof id === 'string' && !deletedIds.has(id));
    }
    return cleaned;
};

const handlePull = async (req: ApiRequest, res: ApiResponse, phone: string) => {
    const classId = getQueryParam(req, 'classId');
    const scope = getQueryParam(req, 'scope');
    if (scope === 'capabilities') return res.status(200).json(process.env.CLOUD_PROVIDER === 'firestore'
        ? { encoding: SYNC_ENCODING, maxExpandedBytes: MAX_SYNC_EXPANDED_BYTES } : {});
    const redis = await getRedis();
    // Vérification légère des autres appareils : une seule lecture, aucune donnée.
    if (scope === 'revision') return res.status(200).json({ revision: await readAccountRevision(redis, phone) });

    if (classId) {
        const blob = await redis.get<LessonsBlob>(KEYS.lessons(phone, classId));
        if (!blob) {
            throw new HttpError(404, 'Aucune donnée cloud pour cette classe.');
        }
        return res.status(200).json(blob);
    }

    const [globalClock, assignment, globalPolicy, policyAssignment] = await Promise.all([
        redis.get<TimetableClockPolicy>(KEYS.adminTimetableClock),
        redis.get<TimetableClockAssignment>(KEYS.adminTimetableClockForUser(phone)),
        redis.get<EvaluationPolicy>(KEYS.adminEvaluationPolicy),
        redis.get<EvaluationPolicyAssignment>(KEYS.adminEvaluationPolicyForUser(phone)),
    ]);
    const timetableClock = resolveTimetableClock(globalClock ?? DEFAULT_TIMETABLE_CLOCK, assignment);
    // Politique du contrôle continu : autoritaire, résolue ici, jamais lue dans les réglages du professeur.
    const evaluationPolicy = resolveEvaluationPolicy(normalizeEvaluationPolicy(globalPolicy), normalizeEvaluationAssignment(policyAssignment));
    if (scope === 'timetableClock') {
        return res.status(200).json({ timetableClock });
    }

    // Révision lue AVANT les données : une écriture intercalée provoque au pire une relecture.
    const revision = await readAccountRevision(redis, phone);
    const blob = (await redis.get<ClassesBlob>(KEYS.classes(phone))) ?? EMPTY_BLOB;
    res.status(200).json({ ...blob, timetableClock, evaluationPolicy, revision });
};

const handlePush = async (req: ApiRequest, res: ApiResponse, phone: string) => {
    const body = await decodeSyncPayload<SyncPushBody>(req.body, process.env.CLOUD_PROVIDER === 'firestore');

    const redis = await getRedis();
    const pipeline = await beginAccountWrite(redis, phone);
    const now = new Date().toISOString();
    const existing = (await redis.get<ClassesBlob>(KEYS.classes(phone))) ?? EMPTY_BLOB;
    const requestedClasses = assertValidClasses(body.classes);
    const incomingDeletedClasses = readDeletedClasses(body, now);
    const deletedClasses: Record<string, { deletedAt: string }> = {
        ...(existing.deletedClasses ?? {}),
    };
    for (const [id, tombstone] of Object.entries(incomingDeletedClasses)) {
        const known = deletedClasses[id];
        if (!known || tombstone.deletedAt >= known.deletedAt) deletedClasses[id] = tombstone;
    }
    const deletedClassIds = new Set(Object.keys(deletedClasses));
    const requestedById = new Map(requestedClasses.map(classInfo => [classInfo.id, classInfo]));
    const existingById = new Map((existing.classes ?? []).map(classInfo => [classInfo.id, classInfo]));
    const adminClassOverrides = { ...(existing.adminClassOverrides ?? {}) };
    // Keep server classes missing from stale devices; merge identity on its own clock.
    const classIds = new Set([...existingById.keys(), ...requestedById.keys()]);
    const classes = assignClassColors(Array.from(classIds)
        .filter(classId => !deletedClassIds.has(classId))
        .map(classId => {
            const teacherClass = requestedById.get(classId) ?? existingById.get(classId);
            const adminClass = adminClassOverrides[classId];
            // An old notebook upload cannot replace newer identity fields.
            return mergeClassMetadata(existingById.get(classId), teacherClass!, adminClass);
        })
        .filter(Boolean));

    const classMeta: ClassesBlob['classMeta'] = { ...existing.classMeta };
    const validClassIds = new Set(classes.map(c => c.id));
    const requestedClassIds = new Set(requestedClasses.map(c => c.id));
    const submittedSettings = assertValidSyncSettings(body.settings, requestedClassIds);
    const submittedSettingsAt = isTimestamp(body.settingsUpdatedAt) ? body.settingsUpdatedAt : now;
    const settingsRev = revisionOf(existing.settingsRev);
    // Réglages fondés sur une révision dépassée : refusés, l'appareil fusionne puis renvoie.
    const acceptSettings = !!submittedSettings && acceptsWrite(baseRevisionOf(body.settingsBaseRev), settingsRev,
        () => !existing.settingsUpdatedAt || Date.parse(submittedSettingsAt) >= Date.parse(existing.settingsUpdatedAt));
    // Les dates de devoirs imposées par la direction survivent à un appareil
    // resté hors ligne : le filigrane les protège jusqu'à un réglage plus récent.
    let adminAssessmentDatesUpdatedAt: Record<string, string> = { ...(existing.adminAssessmentDatesUpdatedAt ?? {}) };
    let acceptedSettings = acceptSettings ? submittedSettings! : (existing.settings ?? {});
    if (acceptSettings) {
        const mergedDates = mergeAdminAssessmentDates(
            submittedSettings!.assessmentDates as Record<string, unknown> | undefined,
            existing.settings?.assessmentDates as Record<string, unknown> | undefined,
            adminAssessmentDatesUpdatedAt,
            submittedSettingsAt,
        );
        acceptedSettings = { ...submittedSettings!, assessmentDates: mergedDates.assessmentDates };
        if (submittedSettings!.sessionRemarkOverrides === undefined && existing.settings?.sessionRemarkOverrides !== undefined) {
            acceptedSettings.sessionRemarkOverrides = existing.settings.sessionRemarkOverrides;
        }
        acceptedSettings = mergePedagogicalDocuments(acceptedSettings, existing.settings ?? {});
        adminAssessmentDatesUpdatedAt = mergedDates.watermarks;
    }
    // Impressions confirmées : union par séance, bornée, classes inconnues écartées (jamais de 400).
    const printHistory = mergePrintHistory(existing.settings?.printHistory, submittedSettings?.printHistory, validClassIds);
    if (printHistory !== undefined) acceptedSettings = { ...acceptedSettings, printHistory };
    acceptedSettings = { ...acceptedSettings, classRosters: acceptRosterEdits(
        existing.settings?.classRosters as Record<string, ClassRoster> | undefined,
        submittedSettings?.classRosters as Record<string, ClassRoster> | undefined, now) };
    const submittedTimetable = assertValidTimetable(body.timetable, requestedClassIds);
    const acceptLegacySchedule = !existing.settingsUpdatedAt && !submittedSettings;
    const timetable = ((acceptSettings || acceptLegacySchedule ? submittedTimetable : undefined) ?? existing.timetable ?? [])
        .filter(entry => !deletedClassIds.has(entry.classId));

    const lessons = assertValidLessonsPayload(body.lessons, requestedClassIds)
        .filter(entry => validClassIds.has(entry.classId));
    // Un appareil resté hors ligne peut pousser une ancienne copie après une
    // importation administrative. Le watermark ne protège que ces imports (une
    // simple édition du nom de classe ne doit pas bloquer un cours légitime).
    const adminLessonsUpdatedAt = { ...(existing.adminLessonsUpdatedAt ?? {}) };
    // Un cahier fondé sur la révision courante est accepté ; sinon l'appareil
    // fusionne la version du cloud avec la sienne avant de renvoyer (staleClassIds).
    const acceptedLessons = lessons.filter(entry => acceptsWrite(entry.baseRev, revisionOf(classMeta[entry.classId]?.rev), () => {
        const watermark = adminLessonsUpdatedAt[entry.classId];
        const remoteUpdatedAt = classMeta[entry.classId]?.updatedAt;
        // A device reconnecting with old work must not replace a newer notebook.
        // Compare instants, including legacy timestamps with timezone offsets.
        return (!watermark || Date.parse(entry.updatedAt) > Date.parse(watermark))
            && (!remoteUpdatedAt || Date.parse(entry.updatedAt) >= Date.parse(remoteUpdatedAt));
    }));
    const acceptedIds = new Set(acceptedLessons.map(entry => entry.classId));
    const rejectedIds = new Set(lessons.filter(entry => !acceptedIds.has(entry.classId)).map(entry => entry.classId));
    for (const entry of acceptedLessons) {
        classMeta[entry.classId] = { updatedAt: entry.updatedAt || now, rev: revisionOf(classMeta[entry.classId]?.rev) + 1 };
        delete adminLessonsUpdatedAt[entry.classId];
    }

    for (const id of deletedClassIds) {
        delete classMeta[id];
        delete adminClassOverrides[id];
        delete adminLessonsUpdatedAt[id];
        delete adminAssessmentDatesUpdatedAt[id];
    }
    // purge des métadonnées orphelines (classe absente de la liste poussée)
    for (const id of Object.keys(classMeta)) {
        if (!validClassIds.has(id)) delete classMeta[id];
    }

    const nextBlob: ClassesBlob = {
        classes,
        schedules: ((acceptSettings || acceptLegacySchedule) && Array.isArray(body.schedules) ? body.schedules : existing.schedules)
            .filter(schedule => !deletedClassIds.has(schedule.classId)),
        timetable,
        settings: sanitizeSettings(acceptedSettings, deletedClassIds),
        settingsUpdatedAt: acceptSettings
            ? submittedSettingsAt
            : (existing.settingsUpdatedAt ?? ''),
        settingsRev: acceptSettings ? settingsRev + 1 : settingsRev,
        classMeta,
        adminClassOverrides,
        adminAssessmentDatesUpdatedAt,
        adminLessonsUpdatedAt,
        deletedClasses,
        updatedAt: now,
    };

    pipeline.set(KEYS.classes(phone), nextBlob);
    for (const entry of acceptedLessons) {
        pipeline.set(KEYS.lessons(phone, entry.classId), {
            lessonsData: entry.lessonsData,
            ...(entry.contentDirection ? { contentDirection: entry.contentDirection } : {}),
            updatedAt: entry.updatedAt || now,
            rev: classMeta[entry.classId].rev,
        } satisfies LessonsBlob);
    }
    // Seules les suppressions NOUVELLES (ou une classe tombée qui avait encore un
    // cahier connu) effacent le cahier : rejouer chaque tombstone historique à
    // chaque envoi faisait grandir le coût sans fin et finissait par dépasser la
    // limite d'opérations d'une transaction Firestore (≈ 450), bloquant TOUS les envois.
    const knownDeletedIds = new Set(Object.keys(existing.deletedClasses ?? {}));
    for (const id of deletedClassIds) {
        if (!knownDeletedIds.has(id) || existing.classMeta?.[id] || existingById.has(id)) {
            pipeline.del(KEYS.lessons(phone, id));
        }
    }
    if (body.snapshot && typeof body.snapshot === 'object') {
        // Le snapshot est une projection consultée par le cron : on valide la
        // totalité de sa structure avant de la stocker. Le téléphone et
        // l'horodatage restent imposés par la session serveur.
        const snapshot = assertValidTeacherSnapshot(body.snapshot, phone, {
            syncedAt: now,
            validClassIds: requestedClassIds,
        });
        const storedSnapshot = await redis.hget<TeacherSnapshot>(KEYS.adminSnapshots, phone);
        // Taken from accepted cloud settings, never an untrusted/stale snapshot.
        snapshot.establishmentName = typeof nextBlob.settings?.establishmentName === 'string'
            ? nextBlob.settings.establishmentName.trim().slice(0, 200) : '';
        if (storedSnapshot?.contactPhone !== undefined) {
            snapshot.contactPhone = storedSnapshot.contactPhone;
            if (storedSnapshot.email) snapshot.email = storedSnapshot.email;
            snapshot.blocked = storedSnapshot.blocked === true;
            snapshot.pendingMessages = storedSnapshot.pendingMessages ?? 0;
            snapshot.pendingRequests = storedSnapshot.pendingRequests ?? 0;
            snapshot.lastMessageAt = storedSnapshot.lastMessageAt ?? null;
        }
        const previousById = new Map((storedSnapshot?.classes ?? []).map(item => [item.id, item]));
        const incomingById = new Map(snapshot.classes.map(item => [item.id, item]));
        snapshot.classes = classes.flatMap(classInfo => {
            const previous = previousById.get(classInfo.id);
            const entry = rejectedIds.has(classInfo.id) || (adminLessonsUpdatedAt[classInfo.id] && previous)
                ? previous : incomingById.get(classInfo.id) ?? previous;
            return entry ? [{ ...entry, name: classInfo.name, subject: classInfo.subject, cycle: classInfo.cycle }] : [];
        });
        pipeline.hset(KEYS.adminSnapshots, { [phone]: snapshot });
    } else if (acceptSettings) {
        const snapshot = await redis.hget<TeacherSnapshot>(KEYS.adminSnapshots, phone);
        if (snapshot) pipeline.hset(KEYS.adminSnapshots, { [phone]: { ...snapshot,
            establishmentName: typeof nextBlob.settings?.establishmentName === 'string'
                ? nextBlob.settings.establishmentName.trim().slice(0, 200) : '',
        } });
    }
    const revision = await pipeline.exec();

    res.status(200).json({ ok: true, serverTime: now, revision, previousRevision: pipeline.baseRevision, classMeta, deletedClasses,
        acceptedClassIds: acceptedLessons.map(entry => entry.classId), settingsAccepted: acceptSettings, classRosters: nextBlob.settings?.classRosters,
        settingsRev: nextBlob.settingsRev,
        // Écritures refusées car fondées sur une révision dépassée : à fusionner puis renvoyer.
        staleClassIds: lessons.filter(entry => entry.baseRev !== undefined && rejectedIds.has(entry.classId)).map(entry => entry.classId),
        settingsStale: !!submittedSettings && !acceptSettings && baseRevisionOf(body.settingsBaseRev) !== undefined });
};

export default async function handler(req: ApiRequest, res: ApiResponse) {
    res.setHeader('Cache-Control', 'no-store');
    try {
        const { phone } = await requireUser(req);
        assertWorkspaceOwner(req.headers['x-workspace-owner'], phone);
        if (req.method === 'GET') {
            return await handlePull(req, res, phone);
        }
        if (req.method === 'POST') {
            return await replayOnConflict(() => handlePush(req, res, phone));
        }
        throw new HttpError(405, 'Méthode non autorisée.');
    } catch (error) {
        sendError(res, error);
    }
}
