import { schoolYearLabelFromDate } from '@/domain/calendar/calendar';
import { readCachedConfig } from './configStorage';
import { readStoredClasses } from './localClassStorage';
import { readCachedLessons } from './notebookStorage';
import { writeDurably } from './safeStorage';

export interface ArchiveMeta {
  id: string;
  yearLabel: string;
  classCount: number;
  bytes: number;
  createdAt: string;
}

const ARCHIVES_INDEX_KEY = 'cdt_archives_index_v1';
const ARCHIVE_BLOB_PREFIX = 'cdt_archive_blob_v1_';

export function currentYearLabel(schoolYearStart?: string): string {
  const date = schoolYearStart && /^\d{4}-\d{2}-\d{2}/.test(schoolYearStart)
    ? schoolYearStart.slice(0, 10)
    : new Date().toISOString().slice(0, 10);
  return schoolYearLabelFromDate(date);
}

export function listArchives(): ArchiveMeta[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(ARCHIVES_INDEX_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is ArchiveMeta =>
          Boolean(item) &&
          typeof item === 'object' &&
          typeof (item as ArchiveMeta).id === 'string' &&
          typeof (item as ArchiveMeta).yearLabel === 'string',
      )
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  } catch {
    return [];
  }
}

export function createArchive(yearLabel: string): ArchiveMeta | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const id =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `arc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    const createdAt = new Date().toISOString();
    const config = readCachedConfig();
    const classes = readStoredClasses();
    const notebooks: Record<string, unknown> = {};
    for (const cls of classes) {
      const raw = localStorage.getItem(`classData_v1_${cls.id}`);
      if (raw) {
        try { notebooks[cls.id] = JSON.parse(raw); } catch { notebooks[cls.id] = { lessonsData: readCachedLessons(cls.id) }; }
      } else {
        notebooks[cls.id] = { lessonsData: [] };
      }
    }
    const payload = JSON.stringify({
      format: 'mon-cahier-de-textes-archive',
      version: 2,
      exportedAt: createdAt,
      yearLabel,
      config,
      classes,
      notebooks,
    }, null, 2);

    const bytes = new TextEncoder().encode(payload).byteLength;
    writeDurably(`${ARCHIVE_BLOB_PREFIX}${id}`, payload);
    const meta: ArchiveMeta = {
      id,
      yearLabel,
      classCount: classes.length,
      bytes,
      createdAt,
    };
    const nextIndex = [meta, ...listArchives().filter(item => item.id !== id)];
    writeDurably(ARCHIVES_INDEX_KEY, JSON.stringify(nextIndex));
    return meta;
  } catch {
    return null;
  }
}

export function downloadArchive(meta: ArchiveMeta): boolean {
  if (typeof localStorage === 'undefined' || typeof document === 'undefined') return false;
  const raw = localStorage.getItem(`${ARCHIVE_BLOB_PREFIX}${meta.id}`);
  if (!raw) return false;
  const blob = new Blob([raw], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `cahier-archive-${meta.yearLabel.replace(/[^\w-]+/g, '-')}.json`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
  return true;
}

export function deleteArchive(id: string): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.removeItem(`${ARCHIVE_BLOB_PREFIX}${id}`);
    const next = listArchives().filter(item => item.id !== id);
    writeDurably(ARCHIVES_INDEX_KEY, JSON.stringify(next));
  } catch {
    /* ignore */
  }
}
