import type { ClassInfo } from '@/types';
import { assignClassColors } from '@/domain/classes/classColors';
import { LocalSyncDataError } from './localJson';

export const CLASS_STORAGE_KEY = 'classManager_v1';

export function readStoredClasses(storage: Storage = localStorage): ClassInfo[] {
  if (typeof storage === 'undefined') return [];
  const raw = storage.getItem(CLASS_STORAGE_KEY);
  if (raw === null) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new LocalSyncDataError(CLASS_STORAGE_KEY);
  }
  if (!Array.isArray(parsed)) {
    throw new LocalSyncDataError(CLASS_STORAGE_KEY, 'Liste des classes locale invalide.');
  }
  const valid = parsed.filter(
    (item): item is ClassInfo =>
      Boolean(item) &&
      typeof item === 'object' &&
      typeof (item as ClassInfo).id === 'string' &&
      typeof (item as ClassInfo).name === 'string',
  );
  if (valid.length !== parsed.length) {
    throw new LocalSyncDataError(CLASS_STORAGE_KEY, 'Entrée de classe locale corrompue.');
  }
  return assignClassColors(valid);
}
