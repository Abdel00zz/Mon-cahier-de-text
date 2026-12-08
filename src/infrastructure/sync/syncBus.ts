import { readStorageItem, writeStorageItem } from '../storage/safeStorage';

export type SyncEvent = 'dirty' | 'classes-changed' | 'config-changed' | 'pull-applied';

export interface ClassSyncMeta {
    localUpdatedAt?: string;
    lastSyncedAt?: string;
    rev?: number;
}

export interface SettingsSyncMeta {
    localUpdatedAt?: string;
    lastSyncedAt?: string;
    rev?: number;
}

export interface DeletedClassRecord {
    id: string;
    deletedAt: string;
}

export interface PendingSyncWork {
    dirtyClassIds: string[];
    dirtyClassVersions: Record<string, number>;
    classesListDirty: boolean;
    listVersion: number;
    deletedClassIds: string[];
    deletedClasses: DeletedClassRecord[];
}

export interface SyncProgress {
    state: 'idle' | 'pulling' | 'notebooks' | 'ready' | 'failed';
    total: number;
    done: number;
    classId: string | null;
}

const SYNC_META_KEY = 'syncMeta_v1';
const SETTINGS_META_KEY = 'settingsSyncMeta_v1';
const PENDING_WORK_KEY = 'syncPending_v1';

type EventSource = string | symbol;
type EventListener = (source?: EventSource, keys?: string[]) => void;

const listeners = new Map<SyncEvent, Set<EventListener>>();
const progressListeners = new Set<() => void>();

let progressSnapshot: SyncProgress = { state: 'idle', total: 0, done: 0, classId: null };

let pendingWork: PendingSyncWork = loadPendingWork();

function defaultPendingWork(): PendingSyncWork {
    return {
        dirtyClassIds: [],
        dirtyClassVersions: {},
        classesListDirty: false,
        listVersion: 0,
        deletedClassIds: [],
        deletedClasses: [],
    };
}

function loadPendingWork(): PendingSyncWork {
    const raw = readStorageItem(PENDING_WORK_KEY);
    if (!raw) return defaultPendingWork();
    try {
        const parsed = JSON.parse(raw) as Partial<PendingSyncWork>;
        return {
            dirtyClassIds: Array.isArray(parsed.dirtyClassIds) ? parsed.dirtyClassIds.filter((x): x is string => typeof x === 'string') : [],
            dirtyClassVersions: parsed.dirtyClassVersions && typeof parsed.dirtyClassVersions === 'object' ? parsed.dirtyClassVersions : {},
            classesListDirty: Boolean(parsed.classesListDirty),
            listVersion: typeof parsed.listVersion === 'number' ? parsed.listVersion : 0,
            deletedClassIds: Array.isArray(parsed.deletedClassIds) ? parsed.deletedClassIds.filter((x): x is string => typeof x === 'string') : [],
            deletedClasses: Array.isArray(parsed.deletedClasses) ? parsed.deletedClasses : [],
        };
    } catch {
        return defaultPendingWork();
    }
}

function persistPendingWork(): void {
    writeStorageItem(PENDING_WORK_KEY, JSON.stringify(pendingWork));
}

function emit(event: SyncEvent, source?: EventSource, keys?: string[]): void {
    const set = listeners.get(event);
    if (!set) return;
    for (const listener of Array.from(set)) {
        try {
            listener(source, keys);
        } catch {
            // Keep notifying other subscribers
        }
    }
}

export function subscribe(event: SyncEvent, listener: (source?: any, keys?: string[]) => void): () => void {
    let set = listeners.get(event);
    if (!set) {
        set = new Set();
        listeners.set(event, set);
    }
    set.add(listener);
    return () => {
        set?.delete(listener);
    };
}

export function readSyncProgress(): SyncProgress {
    return progressSnapshot;
}

export function subscribeSyncProgress(listener: () => void): () => void {
    progressListeners.add(listener);
    return () => {
        progressListeners.delete(listener);
    };
}

export function notifySyncProgress(patch: Partial<SyncProgress>): void {
    progressSnapshot = {
        ...progressSnapshot,
        ...patch,
    };
    for (const listener of Array.from(progressListeners)) {
        try {
            listener();
        } catch {
            // Ignore subscriber errors
        }
    }
}

export function readSyncMeta(): Record<string, ClassSyncMeta> {
    const raw = readStorageItem(SYNC_META_KEY);
    if (!raw) return {};
    try {
        const parsed = JSON.parse(raw);
        return parsed && typeof parsed === 'object' ? (parsed as Record<string, ClassSyncMeta>) : {};
    } catch {
        return {};
    }
}

export function writeSyncMeta(meta: Record<string, ClassSyncMeta>): void {
    writeStorageItem(SYNC_META_KEY, JSON.stringify(meta));
}

export function touchClassSyncMeta(classId: string, updatedAt = new Date().toISOString()): void {
    const meta = readSyncMeta();
    meta[classId] = {
        ...meta[classId],
        localUpdatedAt: updatedAt,
    };
    writeSyncMeta(meta);
}

export function markClassSynced(classId: string, syncedAt: string, rev?: number): void {
    const meta = readSyncMeta();
    meta[classId] = {
        ...meta[classId],
        localUpdatedAt: syncedAt,
        lastSyncedAt: syncedAt,
        ...(rev !== undefined ? { rev } : {}),
    };
    writeSyncMeta(meta);
}

export function readSettingsSyncMeta(): SettingsSyncMeta {
    const raw = readStorageItem(SETTINGS_META_KEY);
    if (!raw) return {};
    try {
        const parsed = JSON.parse(raw);
        return parsed && typeof parsed === 'object' ? (parsed as SettingsSyncMeta) : {};
    } catch {
        return {};
    }
}

export function touchSettingsSyncMeta(updatedAt = new Date().toISOString()): void {
    const meta = readSettingsSyncMeta();
    writeStorageItem(
        SETTINGS_META_KEY,
        JSON.stringify({ ...meta, localUpdatedAt: updatedAt }),
    );
}

export function writeSettingsSyncMeta(meta: SettingsSyncMeta): void {
    writeStorageItem(SETTINGS_META_KEY, JSON.stringify(meta));
}

export function getPendingWork(): PendingSyncWork {
    return {
        dirtyClassIds: [...pendingWork.dirtyClassIds],
        dirtyClassVersions: { ...pendingWork.dirtyClassVersions },
        classesListDirty: pendingWork.classesListDirty,
        listVersion: pendingWork.listVersion,
        deletedClassIds: [...pendingWork.deletedClassIds],
        deletedClasses: [...pendingWork.deletedClasses],
    };
}

export function hasPendingWork(): boolean {
    return (
        pendingWork.classesListDirty ||
        pendingWork.dirtyClassIds.length > 0 ||
        pendingWork.deletedClassIds.length > 0 ||
        pendingWork.deletedClasses.length > 0
    );
}

export function markClassDirty(classId: string): void {
    if (!classId) return;
    if (!pendingWork.dirtyClassIds.includes(classId)) {
        pendingWork.dirtyClassIds = [...pendingWork.dirtyClassIds, classId];
    }
    pendingWork.dirtyClassVersions = {
        ...pendingWork.dirtyClassVersions,
        [classId]: (pendingWork.dirtyClassVersions[classId] ?? 0) + 1,
    };
    persistPendingWork();
    emit('dirty', classId);
}

export function markClassesListDirty(): void {
    pendingWork.classesListDirty = true;
    pendingWork.listVersion += 1;
    persistPendingWork();
    emit('dirty', 'classes');
}

export function markClassDeleted(classId: string, deletedAt = new Date().toISOString()): void {
    if (!classId) return;
    pendingWork.dirtyClassIds = pendingWork.dirtyClassIds.filter(id => id !== classId);
    delete pendingWork.dirtyClassVersions[classId];
    if (!pendingWork.deletedClassIds.includes(classId)) {
        pendingWork.deletedClassIds = [...pendingWork.deletedClassIds, classId];
    }
    pendingWork.deletedClasses = [
        ...pendingWork.deletedClasses.filter(entry => entry.id !== classId),
        { id: classId, deletedAt },
    ];
    pendingWork.classesListDirty = true;
    pendingWork.listVersion += 1;
    persistPendingWork();
    emit('dirty', classId);
}

export function clearPendingWork(snapshot?: PendingSyncWork): void {
    if (!snapshot) {
        pendingWork = defaultPendingWork();
        persistPendingWork();
        return;
    }

    const remainingDirtyIds = pendingWork.dirtyClassIds.filter(id => {
        if (!snapshot.dirtyClassIds.includes(id)) return true;
        const currentVer = pendingWork.dirtyClassVersions[id] ?? 0;
        const clearedVer = snapshot.dirtyClassVersions[id] ?? 0;
        return currentVer > clearedVer;
    });

    const remainingVersions: Record<string, number> = {};
    for (const id of remainingDirtyIds) {
        if (pendingWork.dirtyClassVersions[id] !== undefined) {
            remainingVersions[id] = pendingWork.dirtyClassVersions[id];
        }
    }

    const listCleared = snapshot.listVersion > 0 && pendingWork.listVersion <= snapshot.listVersion;
    const clearedDeletedIds = new Set(snapshot.deletedClassIds);

    pendingWork = {
        dirtyClassIds: remainingDirtyIds,
        dirtyClassVersions: remainingVersions,
        classesListDirty: listCleared ? false : pendingWork.classesListDirty,
        listVersion: listCleared ? 0 : pendingWork.listVersion,
        deletedClassIds: pendingWork.deletedClassIds.filter(id => !clearedDeletedIds.has(id)),
        deletedClasses: pendingWork.deletedClasses.filter(entry => !clearedDeletedIds.has(entry.id)),
    };
    persistPendingWork();
}

export function notifyClassesChanged(source?: EventSource): void {
    emit('classes-changed', source);
}

export function notifyConfigChanged(source?: EventSource, keys?: string[]): void {
    emit('config-changed', source, keys);
}

export function notifyPullApplied(): void {
    emit('pull-applied');
}

export function commitClassMutation(classId: string, updatedAt = new Date().toISOString()): void {
    touchClassSyncMeta(classId, updatedAt);
    markClassDirty(classId);
}

export function reloadSyncState(): void {
    pendingWork = loadPendingWork();
    progressSnapshot = { state: 'idle', total: 0, done: 0, classId: null };
    for (const listener of Array.from(progressListeners)) {
        try {
            listener();
        } catch {
            // Ignore
        }
    }
}
