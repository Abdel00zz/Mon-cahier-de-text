import type { NotebookContentOrigin } from '../../types';
import { readStorageItem, writeStorageItem } from './safeStorage';

const ORIGIN_KEY_PREFIX = 'notebookOrigin_v1_';
const VALID_ORIGINS = new Set<NotebookContentOrigin>(['personal', 'predefined', 'imported']);

export function normalizeNotebookOrigin(value: unknown): NotebookContentOrigin | undefined {
  if (typeof value === 'string' && VALID_ORIGINS.has(value as NotebookContentOrigin)) {
    return value as NotebookContentOrigin;
  }
  if (value && typeof value === 'object' && 'source' in value) {
    const source = (value as { source?: unknown }).source;
    if (typeof source === 'string' && VALID_ORIGINS.has(source as NotebookContentOrigin)) {
      return source as NotebookContentOrigin;
    }
  }
  return undefined;
}

export function readNotebookOrigin(classId: string): NotebookContentOrigin | undefined {
  const raw = readStorageItem(`${ORIGIN_KEY_PREFIX}${classId}`);
  if (!raw) return undefined;
  const direct = normalizeNotebookOrigin(raw);
  if (direct) return direct;
  try {
    return normalizeNotebookOrigin(JSON.parse(raw));
  } catch {
    return undefined;
  }
}

export function recordNotebookOrigin(
  classId: string,
  origin: NotebookContentOrigin,
  isCurrent?: () => boolean,
): void {
  if (isCurrent && !isCurrent()) return;
  writeStorageItem(`${ORIGIN_KEY_PREFIX}${classId}`, origin);
}
