import { readStoredClasses, CLASS_STORAGE_KEY } from './localClassStorage';
import { readCachedConfig } from './configStorage';
import { readStoredNotebook } from './notebookStorage';
import { writeDurably } from './safeStorage';
import { markClassDirty, markClassesListDirty, notifyClassesChanged, notifyConfigChanged } from '../sync/syncBus';

export interface BackupPreview {
  format: string;
  version?: string | number;
  classes: number;
  blocks: number;
  classCount: number;
  classNames: string[];
  exportedAt?: string;
  hasConfig: boolean;
}

export function downloadBackup(): void {
  if (typeof document === 'undefined') return;
  const classes = readStoredClasses();
  const config = readCachedConfig();
  const notebooks: Record<string, unknown> = {};
  for (const c of classes) {
    notebooks[c.id] = readStoredNotebook(c.id);
  }
  const payload = JSON.stringify(
    {
      version: 1,
      exportedAt: new Date().toISOString(),
      config,
      classes,
      notebooks,
    },
    null,
    2,
  );
  const blob = new Blob([payload], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `cahier-de-textes-backup-${new Date().toISOString().slice(0, 10)}.json`;
  anchor.click();
  URL.revokeObjectURL(url);
}

export function inspectBackup(raw: unknown): BackupPreview {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('Sauvegarde invalide.');
  }
  const obj = raw as Record<string, unknown>;
  const classes = Array.isArray(obj.classes) ? obj.classes : [];
  if (!Array.isArray(obj.classes) && !obj.config) {
    throw new Error('Sauvegarde invalide.');
  }
  const classNames = classes
    .map(c => (c && typeof c === 'object' && typeof (c as { name?: unknown }).name === 'string' ? (c as { name: string }).name : ''))
    .filter(Boolean);
  const notebooks = obj.notebooks && typeof obj.notebooks === 'object' ? (obj.notebooks as Record<string, { lessonsData?: unknown[] }>) : {};
  let blocks = 0;
  for (const nb of Object.values(notebooks)) {
    if (Array.isArray(nb?.lessonsData)) blocks += nb.lessonsData.length;
  }
  return {
    format: 'Sauvegarde complète',
    version: typeof obj.version === 'number' || typeof obj.version === 'string' ? obj.version : 1,
    classes: classes.length,
    blocks,
    classCount: classes.length,
    classNames,
    exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : undefined,
    hasConfig: Boolean(obj.config && typeof obj.config === 'object'),
  };
}

export function restoreBackup(raw: unknown): number {
  inspectBackup(raw);
  const obj = raw as Record<string, unknown>;
  const classes = Array.isArray(obj.classes) ? obj.classes : [];
  const notebooks = (obj.notebooks && typeof obj.notebooks === 'object' ? obj.notebooks : {}) as Record<string, unknown>;

  if (obj.config && typeof obj.config === 'object') {
    writeDurably('appConfig_v1', JSON.stringify(obj.config));
  }
  writeDurably(CLASS_STORAGE_KEY, JSON.stringify(classes));
  for (const c of classes) {
    const id = c && typeof c === 'object' ? (c as { id?: unknown }).id : undefined;
    if (typeof id === 'string' && id) {
      const nb = notebooks[id] ?? { lessonsData: [] };
      writeDurably(`classData_v1_${id}`, JSON.stringify(nb));
      markClassDirty(id);
    }
  }
  markClassesListDirty();
  notifyClassesChanged();
  notifyConfigChanged();
  return classes.length;
}
