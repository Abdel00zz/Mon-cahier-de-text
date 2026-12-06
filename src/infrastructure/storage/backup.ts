import type { AppConfig, ClassInfo, ContentDirection, LessonsData } from '@/types';
import type { NotebookAdvice } from '@/domain/intelligence/notebookAdvisor';
import { analyseNotebook } from '@/domain/intelligence/notebookAdvisor';
import { assignClassColors } from '@/domain/classes/classColors';
import { migrateLessonsData } from '@/domain/notebook/dataUtils';
import { isContentDirection } from '@/domain/notebook/contentDirection';
import { markClassDirty, markClassesListDirty, notifyClassesChanged, notifyConfigChanged, touchClassSyncMeta, touchSettingsSyncMeta } from '../sync/syncBus';
import { readCachedConfig } from './configStorage';
import { CLASS_STORAGE_KEY, readStoredClasses } from './localClassStorage';
import { writeDurably } from './safeStorage';

export interface BackupPreview {
  format: string;
  version?: number | string;
  exportedAt: string | null;
  classes: number;
  blocks: number;
  advice?: NotebookAdvice[];
}

interface NormalizedBackup {
  format: string;
  version?: number | string;
  exportedAt: string | null;
  config?: Partial<AppConfig>;
  classes: ClassInfo[];
  notebooks: Record<string, { lessonsData: LessonsData; contentDirection?: ContentDirection }>;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value);

function normalizeNotebookEntry(raw: unknown): { lessonsData: LessonsData; contentDirection?: ContentDirection } {
  if (Array.isArray(raw)) {
    return { lessonsData: migrateLessonsData(raw) };
  }
  if (isRecord(raw) && Array.isArray(raw.lessonsData)) {
    return {
      lessonsData: migrateLessonsData(raw.lessonsData),
      ...(isContentDirection(raw.contentDirection) ? { contentDirection: raw.contentDirection } : {}),
    };
  }
  return { lessonsData: [] };
}

function parseBackupEnvelope(raw: unknown): NormalizedBackup {
  if (!isRecord(raw)) {
    throw new Error('Format de sauvegarde invalide.');
  }

  const rawClasses = Array.isArray(raw.classes)
    ? raw.classes
    : Array.isArray(raw.classManager_v1)
      ? raw.classManager_v1
      : null;

  const rawConfig = isRecord(raw.config)
    ? (raw.config as Partial<AppConfig>)
    : isRecord(raw.appConfig_v1)
      ? (raw.appConfig_v1 as Partial<AppConfig>)
      : undefined;

  if (!rawClasses && !rawConfig && !isRecord(raw.notebooks)) {
    throw new Error('Ce fichier ne contient aucune sauvegarde de plateforme.');
  }

  const classes: ClassInfo[] = (rawClasses ?? []).filter(
    (item): item is ClassInfo =>
      isRecord(item) && typeof item.id === 'string' && typeof item.name === 'string',
  );

  const notebooks: Record<string, { lessonsData: LessonsData; contentDirection?: ContentDirection }> = {};
  const sourceNotebooks = isRecord(raw.notebooks)
    ? raw.notebooks
    : isRecord(raw.lessonsByClass)
      ? raw.lessonsByClass
      : isRecord(raw.data)
        ? raw.data
        : {};

  for (const [id, entry] of Object.entries(sourceNotebooks)) {
    notebooks[id] = normalizeNotebookEntry(entry);
  }

  for (const [key, value] of Object.entries(raw)) {
    if (key.startsWith('classData_v1_')) {
      const id = key.slice('classData_v1_'.length);
      if (id && !notebooks[id]) notebooks[id] = normalizeNotebookEntry(value);
    }
  }

  return {
    format: typeof raw.format === 'string' ? raw.format : 'JSON',
    version: typeof raw.version === 'number' || typeof raw.version === 'string' ? raw.version : undefined,
    exportedAt: typeof raw.exportedAt === 'string' ? raw.exportedAt : null,
    config: rawConfig,
    classes: assignClassColors(classes),
    notebooks,
  };
}

export function inspectBackup(raw: unknown): BackupPreview {
  const normalized = parseBackupEnvelope(raw);
  let blocks = 0;
  const allTopLevel: LessonsData = [];
  for (const entry of Object.values(normalized.notebooks)) {
    blocks += entry.lessonsData.length;
    allTopLevel.push(...entry.lessonsData);
  }
  const advice = allTopLevel.length > 0 ? analyseNotebook(allTopLevel) : undefined;
  return {
    format: normalized.format,
    ...(normalized.version !== undefined ? { version: normalized.version } : {}),
    exportedAt: normalized.exportedAt,
    classes: normalized.classes.length,
    blocks,
    ...(advice && advice.length > 0 ? { advice } : {}),
  };
}

export function downloadBackup(): void {
  if (typeof localStorage === 'undefined' || typeof document === 'undefined') {
    throw new Error('Stockage local indisponible.');
  }
  const config = readCachedConfig();
  const classes = readStoredClasses();
  const notebooks: Record<string, unknown> = {};
  for (const cls of classes) {
    const raw = localStorage.getItem(`classData_v1_${cls.id}`);
    if (raw) {
      try { notebooks[cls.id] = JSON.parse(raw); } catch { notebooks[cls.id] = { lessonsData: [] }; }
    } else {
      notebooks[cls.id] = { lessonsData: [] };
    }
  }
  const exportedAt = new Date().toISOString();
  const payload = JSON.stringify({
    format: 'mon-cahier-de-textes-backup',
    version: 2,
    exportedAt,
    config,
    classes,
    notebooks,
  }, null, 2);

  const blob = new Blob([payload], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `sauvegarde-cahier-${exportedAt.slice(0, 10)}.json`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

export function restoreBackup(raw: unknown): number {
  const normalized = parseBackupEnvelope(raw);
  const previousClasses = readStoredClasses();
  const nextIds = new Set(normalized.classes.map(item => item.id));

  for (const prev of previousClasses) {
    if (!nextIds.has(prev.id)) {
      localStorage.removeItem(`classData_v1_${prev.id}`);
      localStorage.removeItem(`editJournal_v1_${prev.id}`);
      localStorage.removeItem(`printMeta_v1_${prev.id}`);
    }
  }

  if (normalized.config) {
    writeDurably('appConfig_v1', JSON.stringify(normalized.config));
    touchSettingsSyncMeta();
    notifyConfigChanged();
  }

  writeDurably(CLASS_STORAGE_KEY, JSON.stringify(normalized.classes));
  for (const cls of normalized.classes) {
    const entry = normalized.notebooks[cls.id] ?? { lessonsData: [] };
    writeDurably(`classData_v1_${cls.id}`, JSON.stringify(entry));
    touchClassSyncMeta(cls.id);
    markClassDirty(cls.id);
  }
  markClassesListDirty();
  notifyClassesChanged();
  return normalized.classes.length;
}
