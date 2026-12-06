import type { ContentDirection, LessonsData } from '@/types';
import { migrateLessonsData } from '@/domain/notebook/dataUtils';
import { isContentDirection } from '@/domain/notebook/contentDirection';
import { LocalSyncDataError } from './localJson';

const DATA_PREFIX = 'classData_v1_';

export interface StoredNotebook {
  lessonsData: LessonsData;
  contentDirection?: ContentDirection;
}

function parseNotebookPayload(classId: string, raw: string | null): StoredNotebook {
  if (raw === null) return { lessonsData: [] };
  const key = `${DATA_PREFIX}${classId}`;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new LocalSyncDataError(key);
  }
  if (Array.isArray(parsed)) {
    return { lessonsData: migrateLessonsData(parsed) };
  }
  if (parsed && typeof parsed === 'object') {
    const obj = parsed as { lessonsData?: unknown; contentDirection?: unknown };
    if (!Array.isArray(obj.lessonsData)) {
      throw new LocalSyncDataError(key, 'Format de cahier local invalide.');
    }
    return {
      lessonsData: migrateLessonsData(obj.lessonsData),
      ...(isContentDirection(obj.contentDirection) ? { contentDirection: obj.contentDirection } : {}),
    };
  }
  throw new LocalSyncDataError(key);
}

export function readStoredNotebook(classId: string, storage: Storage = localStorage): StoredNotebook {
  if (typeof storage === 'undefined') return { lessonsData: [] };
  return parseNotebookPayload(classId, storage.getItem(`${DATA_PREFIX}${classId}`));
}

export function readCachedLessons(classId: string, storage: Storage = localStorage): LessonsData {
  try {
    return readStoredNotebook(classId, storage).lessonsData;
  } catch {
    return [];
  }
}
