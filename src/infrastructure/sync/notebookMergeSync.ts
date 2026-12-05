/**
 * Travail sur plusieurs machines : quand un cahier a changé ici ET dans le
 * cloud depuis le dernier point commun, les deux versions sont fusionnées à
 * partir de cet ancêtre (domain/sync/threeWayMerge) au lieu que la plus
 * récente écrase l'autre. Le résultat repart vers le cloud sur la révision
 * qu'il vient de lire ; si un troisième appareil a écrit entre-temps, le cloud
 * refuse à nouveau et l'on refusionne : aucune écriture n'est perdue.
 */
import type { ContentDirection, LessonsData } from '../../types';
import { mergeNotebooks } from '../../domain/sync/threeWayMerge';
import { writeDurably } from '../storage/safeStorage';
import { backupConflictVersion, fetchLessonsBlob } from './pullHelpers';
import { markClassDirty, markSettingsSynced, type PendingWork, type SyncMeta } from './syncBus';
import { readSyncBase, writeSyncBase } from './syncBaseStore';
import type { SyncableSettings } from './syncSettings';

interface NotebookVersion {
  lessonsData?: LessonsData;
  contentDirection?: ContentDirection;
}

const classSubject = (classId: string) => `class:${classId}`;

/** Le cahier est identique ici et dans le cloud : il devient l'ancêtre des prochaines fusions. */
export const rememberClassBase = (owner: string, classId: string, notebook: NotebookVersion): void =>
  writeSyncBase(owner, classSubject(classId), { lessonsData: notebook.lessonsData ?? [], contentDirection: notebook.contentDirection });

export const readSettingsBase = (owner: string): Promise<SyncableSettings | undefined> => readSyncBase(owner, 'settings');

/** Réglages communs avec le cloud à cette révision. */
export const rememberSettingsSync = (owner: string, syncedAt: string, rev: number | undefined, settings: SyncableSettings | undefined): void => {
  markSettingsSynced(syncedAt, rev);
  if (rev !== undefined && settings) writeSyncBase(owner, 'settings', settings);
};

/** Travail en attente sans les cahiers refusés par le cloud : ils restent à envoyer après fusion. */
export const exceptClasses = (work: PendingWork, classIds: readonly string[]): PendingWork => {
  if (classIds.length === 0) return work;
  const kept = new Set(classIds);
  return {
    ...work,
    dirtyClassIds: work.dirtyClassIds.filter(id => !kept.has(id)),
    dirtyClassVersions: Object.fromEntries(Object.entries(work.dirtyClassVersions).filter(([id]) => !kept.has(id))),
  };
};

/**
 * Prépare la fusion d'un cahier modifié des deux côtés. Rend `null` si le
 * cloud n'a plus ce cahier (le local repart alors tel quel). L'écriture est
 * différée dans `commit` : rien ne touche le stockage avant la fin des lectures.
 */
export const mergeCloudNotebook = async (
  classId: string, owner: string, local: NotebookVersion, localUpdatedAt: string | undefined, signal: AbortSignal,
): Promise<{ conflicts: number; commit: (syncMeta: SyncMeta) => void } | null> => {
  const [remote, base] = await Promise.all([
    fetchLessonsBlob(classId, owner, signal),
    readSyncBase<NotebookVersion>(owner, classSubject(classId)),
  ]);
  if (!remote) return null;
  const remoteData = remote.lessonsData ?? [];
  const localData = local.lessonsData ?? [];
  const remoteAt = remote.updatedAt ?? '';
  // Seule une même donnée changée des deux côtés est arbitrée : la plus récente l'emporte.
  const prefer = localUpdatedAt && localUpdatedAt > remoteAt ? 'local' : 'remote';
  const outcome = base?.lessonsData
    ? mergeNotebooks(base.lessonsData, localData, remoteData, prefer)
    : { merged: prefer === 'local' ? localData : remoteData, conflicts: 1 };
  const contentDirection = base && local.contentDirection === base.contentDirection
    ? remote.contentDirection ?? local.contentDirection
    : local.contentDirection ?? remote.contentDirection;
  return {
    conflicts: outcome.conflicts,
    commit: syncMeta => {
      // Une donnée arbitrée : la version écartée reste récupérable en entier.
      if (outcome.conflicts > 0) backupConflictVersion(classId, prefer === 'local' ? remoteData : localData, prefer === 'local' ? 'cloud' : 'local');
      writeDurably(`classData_v1_${classId}`, JSON.stringify({ lessonsData: outcome.merged, ...(contentDirection ? { contentDirection } : {}) }));
      syncMeta[classId] = { localUpdatedAt: new Date().toISOString(), lastSyncedAt: remoteAt, ...(remote.rev !== undefined ? { rev: remote.rev } : {}) };
      rememberClassBase(owner, classId, remote);
      markClassDirty(classId);
    },
  };
};
