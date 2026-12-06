import type { ContentDirection, LessonsData } from '@/types';
import { commitClassMutation } from '../sync/syncBus';
import { writeDurably } from './safeStorage';

const DATA_PREFIX = 'classData_v1_';

export function saveNotebook(
  classId: string,
  lessonsData: LessonsData,
  contentDirection?: ContentDirection,
): void {
  const payload = JSON.stringify({
    lessonsData,
    ...(contentDirection ? { contentDirection } : {}),
  });
  writeDurably(`${DATA_PREFIX}${classId}`, payload);
  commitClassMutation(classId);
}
