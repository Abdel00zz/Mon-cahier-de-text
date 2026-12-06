import type { ContentDirection, LessonsData } from '../../types';
import { mergeNotebooks, type MergePreference } from '../../domain/sync/threeWayMerge';
import { writeDurably } from '../storage/safeStorage';
import { backupConflictVersion, fetchLessonsBlob } from './pullHelpers';
import { markClassDirty, type PendingSyncWork, type SyncMeta } from './syncBus';

interface StoredClassBase {
  lessonsData: LessonsData;
  contentDirection?: ContentDirection;
  updatedAt?: string;
  rev?: number;
}

interface StoredSettingsBase {
  updatedAt: string;
  rev?: number;
  settings?: Record<string, unknown>;
}

const DB_NAME = 'cdt_sync_bases_v1';
const STORE_NAME = 'bases';

const memoryBases = new Map<string, unknown>();

function openBaseDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise(resolve => {
    try {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function readBaseRecord<T>(key: string): Promise<T | undefined> {
  if (memoryBases.has(key)) return memoryBases.get(key) as T;
  const db = await openBaseDb();
  if (!db) return undefined;
  return new Promise(resolve => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(key);
      req.onsuccess = () => {
        const value = req.result as T | undefined;
        if (value !== undefined) memoryBases.set(key, value);
        resolve(value);
      };
      req.onerror = () => resolve(undefined);
    } catch {
      resolve(undefined);
    }
  });
}

async function writeBaseRecord(key: string, value: unknown): Promise<void> {
  memoryBases.set(key, value);
  const db = await openBaseDb();
  if (!db) return;
  await new Promise<void>(resolve => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export function exceptClasses(work: PendingSyncWork, excludedIds: readonly string[]): PendingSyncWork {
  if (excludedIds.length === 0) return work;
  const excluded = new Set(excludedIds);
  const dirtyClassVersions: Record<string, number> = {};
  for (const [id, version] of Object.entries(work.dirtyClassVersions)) {
    if (!excluded.has(id)) dirtyClassVersions[id] = version;
  }
  return {
    ...work,
    dirtyClassIds: work.dirtyClassIds.filter(id => !excluded.has(id)),
    dirtyClassVersions,
  };
}

export function rememberClassBase(
  owner: string,
  classId: string,
  blob: { lessonsData: LessonsData; contentDirection?: ContentDirection; updatedAt?: string; rev?: number },
): void {
  if (!owner || !classId) return;
  const record: StoredClassBase = {
    lessonsData: blob.lessonsData ?? [],
    ...(blob.contentDirection ? { contentDirection: blob.contentDirection } : {}),
    ...(blob.updatedAt ? { updatedAt: blob.updatedAt } : {}),
    ...(blob.rev !== undefined ? { rev: blob.rev } : {}),
  };
  void writeBaseRecord(`class:${owner}:${classId}`, record);
}

export function rememberSettingsSync(
  owner: string,
  updatedAt: string,
  rev?: number,
  settings?: Record<string, unknown>,
): void {
  if (!owner || !updatedAt) return;
  const record: StoredSettingsBase = {
    updatedAt,
    ...(rev !== undefined ? { rev } : {}),
    ...(settings ? { settings } : {}),
  };
  void writeBaseRecord(`settings:${owner}`, record);
}

export async function readSettingsBase(owner: string): Promise<Record<string, unknown> | undefined> {
  if (!owner) return undefined;
  const record = await readBaseRecord<StoredSettingsBase>(`settings:${owner}`);
  return record?.settings;
}

export async function mergeCloudNotebook(
  classId: string,
  owner: string,
  localNotebook: { lessonsData: LessonsData; contentDirection?: ContentDirection },
  localUpdatedAt: string | undefined,
  signal?: AbortSignal,
): Promise<{ conflicts: number; commit: (syncMeta: SyncMeta) => void } | null> {
  const remote = await fetchLessonsBlob(classId, owner, signal);
  if (!remote) return null;

  const base = await readBaseRecord<StoredClassBase>(`class:${owner}:${classId}`);
  const localMs = localUpdatedAt ? Date.parse(localUpdatedAt) : 0;
  const remoteMs = remote.updatedAt ? Date.parse(remote.updatedAt) : 0;
  const prefer: MergePreference = remoteMs > localMs ? 'remote' : 'local';

  const outcome = mergeNotebooks(
    base?.lessonsData ?? [],
    localNotebook.lessonsData ?? [],
    remote.lessonsData ?? [],
    prefer,
  );
  const contentDirection = localNotebook.contentDirection ?? remote.contentDirection;

  return {
    conflicts: outcome.conflicts,
    commit: (syncMeta: SyncMeta) => {
      if (outcome.conflicts > 0) {
        backupConflictVersion(
          classId,
          prefer === 'local' ? (remote.lessonsData ?? []) : (localNotebook.lessonsData ?? []),
          prefer === 'local' ? 'cloud' : 'local',
        );
      }
      writeDurably(
        `classData_v1_${classId}`,
        JSON.stringify({
          lessonsData: outcome.merged,
          ...(contentDirection ? { contentDirection } : {}),
        }),
      );
      const now = new Date().toISOString();
      rememberClassBase(owner, classId, {
        lessonsData: remote.lessonsData ?? [],
        contentDirection: remote.contentDirection,
        updatedAt: remote.updatedAt,
        rev: remote.rev,
      });
      syncMeta[classId] = {
        localUpdatedAt: now,
        lastSyncedAt: remote.updatedAt ?? now,
        ...(remote.rev !== undefined ? { rev: remote.rev } : {}),
      };
      markClassDirty(classId);
    },
  };
}
