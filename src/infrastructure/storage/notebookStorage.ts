import type { ContentDirection, LessonsData } from '../../types';

export interface StoredNotebook {
  lessonsData: LessonsData;
  contentDirection?: ContentDirection;
}

const DATA_PREFIX = 'classData_v1_';

export function readStoredNotebook(classId: string, storage?: Storage): StoredNotebook {
  const target = storage ?? (typeof localStorage !== 'undefined' ? localStorage : undefined);
  if (!target || !classId) return { lessonsData: [] };
  const raw = target.getItem(DATA_PREFIX + classId);
  if (!raw) return { lessonsData: [] };
  try {
    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return { lessonsData: parsed as LessonsData };
    }
    if (parsed && typeof parsed === 'object') {
      const obj = parsed as { lessonsData?: unknown; contentDirection?: unknown };
      const lessonsData = Array.isArray(obj.lessonsData) ? (obj.lessonsData as LessonsData) : [];
      const contentDirection =
        obj.contentDirection === 'rtl' || obj.contentDirection === 'ltr'
          ? obj.contentDirection
          : undefined;
      return { lessonsData, contentDirection };
    }
    return { lessonsData: [] };
  } catch {
    return { lessonsData: [] };
  }
}

export function readCachedLessons(classId: string, storage?: Storage): LessonsData {
  return readStoredNotebook(classId, storage).lessonsData;
}
