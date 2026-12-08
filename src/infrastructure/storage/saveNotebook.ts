import type { ContentDirection, LessonsData } from '../../types';
import { writeDurably } from './safeStorage';
import { markClassDirty, touchClassSyncMeta } from '../sync/syncBus';

const DATA_PREFIX = 'classData_v1_';

export function saveNotebook(
  classId: string,
  lessonsData: LessonsData,
  contentDirection?: ContentDirection,
): boolean {
  if (!classId || typeof localStorage === 'undefined') return false;
  const key = DATA_PREFIX + classId;
  const payload = JSON.stringify({
    lessonsData,
    ...(contentDirection === 'rtl' || contentDirection === 'ltr' ? { contentDirection } : {}),
  });
  const previous = localStorage.getItem(key);
  if (previous === payload) return false;
  writeDurably(key, payload);
  touchClassSyncMeta(classId);
  markClassDirty(classId);
  return true;
}
