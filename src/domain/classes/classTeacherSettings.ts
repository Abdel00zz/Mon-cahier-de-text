import type { ClassInfo } from '../../types/index.js';

/** These teacher-owned fields are a snapshot: absence also means an explicit clear. */
export function withTeacherClassSettings(base: ClassInfo, settings: ClassInfo): ClassInfo {
  return {
    ...base,
    color: settings.color || base.color,
    courseStartDate: settings.courseStartDate,
    notebookContentOrigin: settings.notebookContentOrigin,
  };
}
