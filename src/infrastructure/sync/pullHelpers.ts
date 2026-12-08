import { dequal } from 'dequal';
import type {
    AppConfig,
    ClassInfo,
    ClassSchedule,
    ContentDirection,
    EvaluationPolicy,
    LessonsData,
    TimetableClockPolicy,
    TimetableSlot,
} from '../../types';
import { mergeClassMetadata } from '../../domain/classes/classMetadata';
import { rostersForClasses } from '../../domain/evaluations/studentRoster';
import { reconcileClassRosters } from '../../domain/evaluations/classRosterSync';
import { apiFetch } from '../../platform/apiFetch';
import { writeStorageItem } from '../storage/safeStorage';
import type { ClassSyncMeta, SettingsSyncMeta } from './syncBus';
import { mergePrintHistory, SYNCABLE_KEYS, type SyncableSettings } from './syncSettings';

export interface ServerClassesBlob {
    classes?: ClassInfo[];
    schedules?: ClassSchedule[];
    timetable?: TimetableSlot[];
    settings?: SyncableSettings;
    settingsUpdatedAt?: string;
    settingsRev?: number;
    classMeta?: Record<string, { updatedAt?: string; rev?: number }>;
    deletedClasses?: Record<string, { deletedAt?: string }>;
    updatedAt?: string;
    revision?: string;
    timetableClock?: TimetableClockPolicy;
    evaluationPolicy?: EvaluationPolicy;
}

export interface ServerLessonsBlob {
    lessonsData?: LessonsData;
    contentDirection?: ContentDirection;
    updatedAt?: string;
    rev?: number;
}

export interface PullDecision {
    serverClass: ClassInfo;
    serverUpdatedAt?: string;
    localIndex: number;
    action: 'apply' | 'merge' | 'requeue' | 'noop';
    conflict: boolean;
    serverIsNewer: boolean;
}

export function backupConflictVersion(
    classId: string,
    lessonsData: LessonsData,
    origin: 'local' | 'cloud',
): void {
    try {
        const key = `conflictBackup_v1_${classId}_${origin}`;
        writeStorageItem(
            key,
            JSON.stringify({
                savedAt: new Date().toISOString(),
                origin,
                lessonsData,
            }),
        );
    } catch {
        // Best effort backup
    }
}

export async function fetchLessonsBlob(
    classId: string,
    owner: string,
    signal?: AbortSignal,
): Promise<ServerLessonsBlob | null> {
    const response = await apiFetch(`/api/sync?classId=${encodeURIComponent(classId)}`, {
        credentials: 'same-origin',
        headers: { 'X-Workspace-Owner': owner },
        signal,
    });
    if (response.status === 404) return null;
    if (!response.ok) return null;
    try {
        return (await response.json()) as ServerLessonsBlob;
    } catch {
        return null;
    }
}

export function mergeRemoteClassList(
    localVisibleClasses: ClassInfo[],
    originalLocalCount: number,
    server: ServerClassesBlob,
): {
    mergedClasses: ClassInfo[];
    localChanged: boolean;
    metadataNeedsPush: boolean;
} {
    const mergedClasses = localVisibleClasses.map(item => ({ ...item }));
    let localChanged = localVisibleClasses.length !== originalLocalCount;
    let metadataNeedsPush = false;

    for (const serverClass of server.classes ?? []) {
        const index = mergedClasses.findIndex(item => item.id === serverClass.id);
        if (index !== -1) {
            const merged = mergeClassMetadata(mergedClasses[index], serverClass);
            if (!dequal(mergedClasses[index], merged)) {
                mergedClasses[index] = merged;
                localChanged = true;
            }
        }
    }

    for (const localClass of mergedClasses) {
        if (!(server.classes ?? []).some(item => item.id === localClass.id)) {
            metadataNeedsPush = true;
        }
    }

    return { mergedClasses, localChanged, metadataNeedsPush };
}

export function computePullDecisions(
    server: ServerClassesBlob,
    mergedClasses: ClassInfo[],
    deletedIds: ReadonlySet<string>,
    syncMeta: Record<string, ClassSyncMeta>,
    queuedClassIds: ReadonlySet<string>,
): PullDecision[] {
    const decisions: PullDecision[] = [];

    for (const serverClass of server.classes ?? []) {
        if (deletedIds.has(serverClass.id)) continue;
        const localIndex = mergedClasses.findIndex(item => item.id === serverClass.id);
        const meta = syncMeta[serverClass.id];
        const serverMeta = server.classMeta?.[serverClass.id];
        const serverUpdatedAt = serverMeta?.updatedAt;
        const localUpdatedAt = meta?.localUpdatedAt;
        const lastSyncedAt = meta?.lastSyncedAt;

        const isLocalDirty = queuedClassIds.has(serverClass.id) || Boolean(localUpdatedAt && (!lastSyncedAt || localUpdatedAt > lastSyncedAt));
        const serverIsNewer = Boolean(serverUpdatedAt && (!lastSyncedAt || serverUpdatedAt > lastSyncedAt));

        if (localIndex === -1) {
            decisions.push({
                serverClass,
                serverUpdatedAt,
                localIndex,
                action: 'apply',
                conflict: false,
                serverIsNewer: true,
            });
            continue;
        }

        if (serverIsNewer && isLocalDirty) {
            decisions.push({
                serverClass,
                serverUpdatedAt,
                localIndex,
                action: 'merge',
                conflict: true,
                serverIsNewer: true,
            });
            continue;
        }

        if (serverIsNewer) {
            decisions.push({
                serverClass,
                serverUpdatedAt,
                localIndex,
                action: 'apply',
                conflict: false,
                serverIsNewer: true,
            });
            continue;
        }

        if (isLocalDirty) {
            decisions.push({
                serverClass,
                serverUpdatedAt,
                localIndex,
                action: 'requeue',
                conflict: false,
                serverIsNewer: false,
            });
            continue;
        }

        decisions.push({
            serverClass,
            serverUpdatedAt,
            localIndex,
            action: 'noop',
            conflict: false,
            serverIsNewer: false,
        });
    }

    return decisions;
}

export function reconcilePulledSettings(
    localConfig: AppConfig,
    server: ServerClassesBlob,
    deletedIds: ReadonlySet<string>,
    settingsMeta: SettingsSyncMeta,
    mergedClasses: ClassInfo[],
    _readLessons: (classId: string) => LessonsData,
    _settingsBase: SyncableSettings | null,
): {
    nextConfig: AppConfig;
    configChanged: boolean;
    appliedSettingsAt?: string;
    appliedSettingsRev?: number;
    settingsNeedPush: boolean;
} {
    const serverSettings = server.settings ?? {};
    const serverUpdatedAt = server.settingsUpdatedAt || '';
    const localUpdatedAt = settingsMeta.localUpdatedAt || '';
    const lastSyncedAt = settingsMeta.lastSyncedAt || '';

    const hasServerSettings = Object.keys(serverSettings).length > 0 || Boolean(serverUpdatedAt);
    const serverIsNewer = Boolean(serverUpdatedAt && (!lastSyncedAt || serverUpdatedAt > lastSyncedAt));
    const localIsDirty = Boolean(localUpdatedAt && (!lastSyncedAt || localUpdatedAt > lastSyncedAt));

    let nextConfig: AppConfig = { ...localConfig };
    let configChanged = false;
    let appliedSettingsAt: string | undefined;
    let appliedSettingsRev: number | undefined;
    let settingsNeedPush = false;

    if (hasServerSettings && (serverIsNewer || !localUpdatedAt)) {
        const nextRecord = nextConfig as unknown as Record<string, unknown>;
        const serverRecord = serverSettings as Record<string, unknown>;
        for (const key of SYNCABLE_KEYS) {
            if (serverRecord[key] !== undefined && !dequal(nextRecord[key], serverRecord[key])) {
                nextRecord[key] = serverRecord[key];
                configChanged = true;
            }
        }
        if (Array.isArray(server.timetable) && !dequal(nextConfig.timetable, server.timetable)) {
            nextConfig.timetable = server.timetable.filter(slot => !deletedIds.has(slot.classId));
            configChanged = true;
        }
        if (Array.isArray(server.schedules) && !dequal(nextConfig.schedules, server.schedules)) {
            nextConfig.schedules = server.schedules.filter(item => !deletedIds.has(item.classId));
            configChanged = true;
        }
        appliedSettingsAt = serverUpdatedAt || new Date().toISOString();
        appliedSettingsRev = server.settingsRev;
    } else if (localIsDirty) {
        settingsNeedPush = true;
    }

    const validClassIds = new Set(mergedClasses.map(c => c.id));
    const serverRosters = serverSettings.classRosters as AppConfig['classRosters'];
    if (serverRosters || localConfig.classRosters) {
        const mergedRosters = rostersForClasses(
            reconcileClassRosters(localConfig.classRosters, serverRosters),
            Array.from(validClassIds),
        );
        if (!dequal(nextConfig.classRosters ?? {}, mergedRosters)) {
            nextConfig = { ...nextConfig, classRosters: mergedRosters };
            configChanged = true;
        }
    }

    const serverPrintHistory = serverSettings.printHistory as AppConfig['printHistory'];
    if (serverPrintHistory || localConfig.printHistory) {
        const mergedHistory = mergePrintHistory(localConfig.printHistory, serverPrintHistory, validClassIds);
        if (!dequal(nextConfig.printHistory ?? {}, mergedHistory)) {
            nextConfig = { ...nextConfig, printHistory: mergedHistory };
            configChanged = true;
        }
    }

    return {
        nextConfig,
        configChanged,
        appliedSettingsAt,
        appliedSettingsRev,
        settingsNeedPush,
    };
}
