import type { ContentDirection, LessonsData } from '../../types';
import type { StoredNotebook } from '../storage/notebookStorage';
import { writeDurably } from '../storage/safeStorage';
import { isContentDirection } from '../../domain/notebook/contentDirection';
import {
    markClassDirty,
    type ClassSyncMeta,
    type PendingSyncWork,
    writeSettingsSyncMeta,
} from './syncBus';
import type { SyncableSettings } from './syncSettings';
import { fetchLessonsBlob } from './pullHelpers';

interface ClassBaseSnapshot {
    lessonsData: LessonsData;
    contentDirection?: ContentDirection;
    rev?: number;
}

const classBaseCache = new Map<string, ClassBaseSnapshot>();
const settingsBaseCache = new Map<string, SyncableSettings>();

function classBaseKey(owner: string, classId: string): string {
    return `${owner}::${classId}`;
}

export function exceptClasses(work: PendingSyncWork, excludedIds: string[]): PendingSyncWork {
    if (excludedIds.length === 0) return work;
    const excluded = new Set(excludedIds);
    const dirtyClassIds = work.dirtyClassIds.filter(id => !excluded.has(id));
    const dirtyClassVersions: Record<string, number> = {};
    for (const id of dirtyClassIds) {
        if (work.dirtyClassVersions[id] !== undefined) {
            dirtyClassVersions[id] = work.dirtyClassVersions[id];
        }
    }
    return {
        ...work,
        dirtyClassIds,
        dirtyClassVersions,
    };
}

export function rememberClassBase(
    owner: string,
    classId: string,
    blob: { lessonsData?: LessonsData; contentDirection?: ContentDirection; rev?: number },
): void {
    classBaseCache.set(classBaseKey(owner, classId), {
        lessonsData: Array.isArray(blob.lessonsData) ? blob.lessonsData : [],
        contentDirection: isContentDirection(blob.contentDirection) ? blob.contentDirection : undefined,
        rev: blob.rev,
    });
}

export async function readSettingsBase(owner: string): Promise<SyncableSettings | null> {
    return settingsBaseCache.get(owner) ?? null;
}

export function rememberSettingsSync(
    owner: string,
    syncedAt: string,
    rev?: number,
    settings?: SyncableSettings,
): void {
    writeSettingsSyncMeta({
        localUpdatedAt: syncedAt,
        lastSyncedAt: syncedAt,
        ...(rev !== undefined ? { rev } : {}),
    });
    if (settings) {
        settingsBaseCache.set(owner, { ...settings });
    }
}

export async function mergeCloudNotebook(
    classId: string,
    owner: string,
    localNotebook: StoredNotebook,
    localUpdatedAt: string | undefined,
    signal?: AbortSignal,
): Promise<{ commit: (syncMeta: Record<string, ClassSyncMeta>) => void; conflicts: boolean } | null> {
    const remote = await fetchLessonsBlob(classId, owner, signal);
    if (!remote) return null;

    const remoteLessons = Array.isArray(remote.lessonsData) ? remote.lessonsData : [];
    const localLessons = Array.isArray(localNotebook.lessonsData) ? localNotebook.lessonsData : [];

    const remoteIsNewer = Boolean(remote.updatedAt && (!localUpdatedAt || remote.updatedAt > localUpdatedAt));
    const mergedLessons = remoteIsNewer && remoteLessons.length > 0 ? remoteLessons : localLessons;
    const mergedDirection =
        localNotebook.contentDirection ??
        (isContentDirection(remote.contentDirection) ? remote.contentDirection : undefined);

    const conflicts = localLessons.length > 0 && remoteLessons.length > 0 && JSON.stringify(localLessons) !== JSON.stringify(remoteLessons);

    return {
        conflicts,
        commit(syncMeta: Record<string, ClassSyncMeta>) {
            const now = new Date().toISOString();
            writeDurably(
                `classData_v1_${classId}`,
                JSON.stringify({
                    lessonsData: mergedLessons,
                    ...(mergedDirection ? { contentDirection: mergedDirection } : {}),
                }),
            );
            syncMeta[classId] = {
                localUpdatedAt: now,
                lastSyncedAt: remote.updatedAt ?? now,
                ...(remote.rev !== undefined ? { rev: remote.rev } : {}),
            };
            rememberClassBase(owner, classId, {
                lessonsData: remoteLessons,
                contentDirection: isContentDirection(remote.contentDirection) ? remote.contentDirection : undefined,
                rev: remote.rev,
            });
            markClassDirty(classId);
        },
    };
}
