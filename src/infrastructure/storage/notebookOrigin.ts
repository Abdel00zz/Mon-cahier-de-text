import type { NotebookContentOrigin } from '@/types';
import { updateClassMetadata } from '@/domain/classes/classMetadata';
import { markClassesListDirty, notifyClassesChanged } from '../sync/syncBus';
import { CLASS_STORAGE_KEY, readStoredClasses } from './localClassStorage';
import { writeDurably } from './safeStorage';

const ORIGIN_PREFIX = 'cdt_notebook_origin_v1_';

export function recordNotebookOrigin(
  classId: string,
  origin: NotebookContentOrigin,
  workspaceIsActive: () => boolean,
): void {
  if (!workspaceIsActive() || typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(`${ORIGIN_PREFIX}${classId}`, origin);
    const classes = readStoredClasses();
    const target = classes.find(item => item.id === classId);
    if (!target || target.notebookContentOrigin === origin) return;
    const next = classes.map(item =>
      item.id === classId ? updateClassMetadata(item, { notebookContentOrigin: origin }) : item,
    );
    writeDurably(CLASS_STORAGE_KEY, JSON.stringify(next));
    markClassesListDirty();
    notifyClassesChanged();
  } catch {
    /* stockage indisponible */
  }
}
