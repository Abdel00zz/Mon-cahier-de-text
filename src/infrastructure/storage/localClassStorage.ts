import type { ClassInfo } from '../../types';

export const CLASS_STORAGE_KEY = 'classManager_v1';

export function readStoredClasses(storage?: Storage): ClassInfo[] {
  const target = storage ?? (typeof localStorage !== 'undefined' ? localStorage : undefined);
  if (!target) return [];
  const raw = target.getItem(CLASS_STORAGE_KEY);
  if (!raw) return [];
  const parsed: unknown = JSON.parse(raw);
  if (!Array.isArray(parsed)) return [];
  return parsed.filter(
    (item): item is ClassInfo =>
      Boolean(item) && typeof item === 'object' && typeof (item as ClassInfo).id === 'string',
  );
}
