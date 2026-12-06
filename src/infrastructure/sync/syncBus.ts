import { bootstrapStore } from './bootstrapStore';

export type SyncBusEvent = 'dirty' | 'pull-applied' | 'config-changed' | 'classes-changed';
export type SyncBusListener = (source?: symbol, keys?: string[]) => void;

export interface SyncClassMetaEntry {
  localUpdatedAt?: string;
  lastSyncedAt?: string;
  rev?: number;
}

export type SyncMeta = Record<string, SyncClassMetaEntry>;

export interface DeletedClassTombstone {
  id: string;
  deletedAt: string;
}

export interface PendingSyncWork {
  dirtyClassIds: string[];
  dirtyClassVersions: Record<string, number>;
  classesListDirty: boolean;
  listVersion: number;
  deletedClassIds: string[];
  deletedClasses: DeletedClassTombstone[];
}

export interface SyncProgress {
  state: 'idle' | 'pulling' | 'notebooks' | 'ready' | 'failed';
  total: number;
  done: number;
  classId: string | null;
}

const SYNC_META_KEY = 'syncMeta_v1';
const PENDING_SYNC_KEY = 'pendingSync_v1';
const SETTINGS_META_KEY = '_settings';

const listeners = new Map<SyncBusEvent, Set<SyncBusListener>>();
const progressListeners = new Set<() => void>();

let progressSnapshot: SyncProgress = { state: 'idle', total: 0, done: 0, classId: null };

const EMPTY_PENDING = (): PendingSyncWork => ({
  dirtyClassIds: [],
  dirtyClassVersions: {},
  classesListDirty: false,
  listVersion: 0,
  deletedClassIds: [],
  deletedClasses: [],
});

const emit = (event: SyncBusEvent, source?: symbol, keys?: string[]) => {
  const set = listeners.get(event);
  if (!set) return;
  for (const listener of [...set]) {
    listener(source, keys);
  }
};

export function subscribe(event: SyncBusEvent, listener: SyncBusListener): () => void {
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

export function notifySyncProgress(update: Partial<SyncProgress> & { state: SyncProgress['state'] }): void {
  const next: SyncProgress = {
    state: update.state,
    total: update.total ?? 0,
    done: update.done ?? 0,
    classId: update.classId ?? null,
  };
  if (
    next.state === progressSnapshot.state &&
    next.total === progressSnapshot.total &&
    next.done === progressSnapshot.done &&
    next.classId === progressSnapshot.classId
  ) {
    return;
  }
  progressSnapshot = next;
  for (const listener of [...progressListeners]) {
    listener();
  }
}

export function readSyncMeta(storage: Storage | undefined = typeof localStorage !== 'undefined' ? localStorage : undefined): SyncMeta {
  if (!storage) return {};
  try {
    const raw = storage.getItem(SYNC_META_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as SyncMeta) : {};
  } catch {
    return {};
  }
}

export function writeSyncMeta(meta: SyncMeta, storage: Storage | undefined = typeof localStorage !== 'undefined' ? localStorage : undefined): void {
  if (!storage) return;
  try {
    storage.setItem(SYNC_META_KEY, JSON.stringify(meta));
  } catch {
    /* ignore storage quota failures on metadata */
  }
}

export function readSettingsSyncMeta(): SyncClassMetaEntry {
  return readSyncMeta()[SETTINGS_META_KEY] ?? {};
}

export function touchSettingsSyncMeta(at = new Date().toISOString()): void {
  const meta = readSyncMeta();
  meta[SETTINGS_META_KEY] = {
    ...meta[SETTINGS_META_KEY],
    localUpdatedAt: at,
  };
  writeSyncMeta(meta);
}

export function touchClassSyncMeta(classId: string, at = new Date().toISOString()): void {
  const meta = readSyncMeta();
  meta[classId] = {
    ...meta[classId],
    localUpdatedAt: at,
  };
  writeSyncMeta(meta);
}

export function markClassSynced(classId: string, updatedAt: string, rev?: number): void {
  const meta = readSyncMeta();
  meta[classId] = {
    ...meta[classId],
    localUpdatedAt: meta[classId]?.localUpdatedAt ?? updatedAt,
    lastSyncedAt: updatedAt,
    ...(rev !== undefined ? { rev } : {}),
  };
  writeSyncMeta(meta);
}

export function getPendingWork(storage: Storage | undefined = typeof localStorage !== 'undefined' ? localStorage : undefined): PendingSyncWork {
  if (!storage) return EMPTY_PENDING();
  try {
    const raw = storage.getItem(PENDING_SYNC_KEY);
    if (!raw) return EMPTY_PENDING();
    const parsed = JSON.parse(raw) as Partial<PendingSyncWork>;
    if (!parsed || typeof parsed !== 'object') return EMPTY_PENDING();
    return {
      dirtyClassIds: Array.isArray(parsed.dirtyClassIds) ? parsed.dirtyClassIds.filter((x): x is string => typeof x === 'string') : [],
      dirtyClassVersions:
        parsed.dirtyClassVersions && typeof parsed.dirtyClassVersions === 'object' && !Array.isArray(parsed.dirtyClassVersions)
          ? parsed.dirtyClassVersions
          : {},
      classesListDirty: parsed.classesListDirty === true,
      listVersion: typeof parsed.listVersion === 'number' && Number.isFinite(parsed.listVersion) ? parsed.listVersion : 0,
      deletedClassIds: Array.isArray(parsed.deletedClassIds) ? parsed.deletedClassIds.filter((x): x is string => typeof x === 'string') : [],
      deletedClasses: Array.isArray(parsed.deletedClasses) ? parsed.deletedClasses : [],
    };
  } catch {
    return EMPTY_PENDING();
  }
}

function writePendingWork(work: PendingSyncWork, storage: Storage | undefined = typeof localStorage !== 'undefined' ? localStorage : undefined): void {
  if (!storage) return;
  try {
    storage.setItem(PENDING_SYNC_KEY, JSON.stringify(work));
  } catch {
    /* ignore */
  }
}

export function hasPendingWork(): boolean {
  const work = getPendingWork();
  return work.dirtyClassIds.length > 0 || work.classesListDirty || work.deletedClassIds.length > 0 || work.deletedClasses.length > 0;
}

export function markClassDirty(classId: string): void {
  if (!classId) return;
  const work = getPendingWork();
  if (!work.dirtyClassIds.includes(classId)) {
    work.dirtyClassIds.push(classId);
  }
  work.dirtyClassVersions[classId] = (work.dirtyClassVersions[classId] ?? 0) + 1;
  writePendingWork(work);
  emit('dirty');
}

export function commitClassMutation(classId: string): void {
  touchClassSyncMeta(classId);
  markClassDirty(classId);
}

export function markClassesListDirty(): void {
  const work = getPendingWork();
  work.classesListDirty = true;
  work.listVersion += 1;
  writePendingWork(work);
  emit('dirty');
}

export function markClassDeleted(classId: string): void {
  if (!classId) return;
  const work = getPendingWork();
  work.dirtyClassIds = work.dirtyClassIds.filter(id => id !== classId);
  delete work.dirtyClassVersions[classId];
  if (!work.deletedClassIds.includes(classId)) {
    work.deletedClassIds.push(classId);
  }
  const now = new Date().toISOString();
  const existingIndex = work.deletedClasses.findIndex(item => item.id === classId);
  if (existingIndex === -1) {
    work.deletedClasses.push({ id: classId, deletedAt: now });
  } else {
    work.deletedClasses[existingIndex] = { id: classId, deletedAt: now };
  }
  work.classesListDirty = true;
  work.listVersion += 1;
  writePendingWork(work);

  const meta = readSyncMeta();
  if (meta[classId]) {
    delete meta[classId];
    writeSyncMeta(meta);
  }
  emit('dirty');
}

export function clearPendingWork(acknowledged: PendingSyncWork): void {
  const current = getPendingWork();
  const ackedIds = new Set(acknowledged.dirtyClassIds);
  const nextDirtyIds = current.dirtyClassIds.filter(id => {
    if (!ackedIds.has(id)) return true;
    const currentVersion = current.dirtyClassVersions[id] ?? 0;
    const ackedVersion = acknowledged.dirtyClassVersions[id] ?? 0;
    return currentVersion > ackedVersion;
  });

  const nextVersions: Record<string, number> = {};
  for (const id of nextDirtyIds) {
    if (current.dirtyClassVersions[id] !== undefined) {
      nextVersions[id] = current.dirtyClassVersions[id];
    }
  }

  const listCleared = acknowledged.listVersion > 0 && current.listVersion <= acknowledged.listVersion;
  const ackedDeletedIds = new Set([
    ...acknowledged.deletedClassIds,
    ...acknowledged.deletedClasses.map(item => item.id),
  ]);

  const next: PendingSyncWork = {
    dirtyClassIds: nextDirtyIds,
    dirtyClassVersions: nextVersions,
    classesListDirty: listCleared ? false : current.classesListDirty,
    listVersion: current.listVersion,
    deletedClassIds: current.deletedClassIds.filter(id => !ackedDeletedIds.has(id)),
    deletedClasses: current.deletedClasses.filter(item => !ackedDeletedIds.has(item.id)),
  };
  writePendingWork(next);
}

export function notifyPullApplied(source?: symbol): void {
  emit('pull-applied', source);
}

export function notifyConfigChanged(source?: symbol, keys?: string[]): void {
  emit('config-changed', source, keys);
}

export function notifyClassesChanged(source?: symbol): void {
  emit('classes-changed', source);
}

export function reloadSyncState(): void {
  bootstrapStore.reset();
  notifySyncProgress({ state: 'idle', total: 0, done: 0, classId: null });
  emit('pull-applied');
}
