import { readStoredClasses } from './localClassStorage';
import { readCachedConfig } from './configStorage';
import { readStoredNotebook } from './notebookStorage';

export interface ArchiveMeta {
  id: string;
  yearLabel: string;
  createdAt: string;
  classCount: number;
  bytes: number;
}

const INDEX_KEY = 'cdt_archives_index_v1';
const DATA_PREFIX = 'cdt_archive_data_v1_';

export function currentYearLabel(schoolYearStart?: string): string {
  const year = schoolYearStart && /^\d{4}/.test(schoolYearStart)
    ? Number(schoolYearStart.slice(0, 4))
    : (() => {
        const now = new Date();
        return now.getMonth() >= 7 ? now.getFullYear() : now.getFullYear() - 1;
      })();
  return `${year}-${year + 1}`;
}

export function listArchives(): ArchiveMeta[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(INDEX_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function createArchive(yearLabel: string): ArchiveMeta | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const classes = readStoredClasses();
    const config = readCachedConfig();
    const notebooks: Record<string, unknown> = {};
    for (const c of classes) {
      notebooks[c.id] = readStoredNotebook(c.id);
    }
    const payload = JSON.stringify({
      version: 1,
      yearLabel,
      exportedAt: new Date().toISOString(),
      config,
      classes,
      notebooks,
    });
    const id = `arch_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    localStorage.setItem(DATA_PREFIX + id, payload);
    const meta: ArchiveMeta = {
      id,
      yearLabel,
      createdAt: new Date().toISOString(),
      classCount: classes.length,
      bytes: new Blob([payload]).size,
    };
    const next = [meta, ...listArchives()];
    localStorage.setItem(INDEX_KEY, JSON.stringify(next));
    return meta;
  } catch {
    return null;
  }
}

export function deleteArchive(id: string): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.removeItem(DATA_PREFIX + id);
    const next = listArchives().filter(item => item.id !== id);
    localStorage.setItem(INDEX_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
}

export function downloadArchive(meta: ArchiveMeta): boolean {
  if (typeof localStorage === 'undefined' || typeof document === 'undefined') return false;
  const payload = localStorage.getItem(DATA_PREFIX + meta.id);
  if (!payload) return false;
  const blob = new Blob([payload], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `archive-cahier-${meta.yearLabel}.json`;
  anchor.click();
  URL.revokeObjectURL(url);
  return true;
}
