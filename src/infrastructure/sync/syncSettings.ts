import type { AppConfig } from '../../types/index.js';
import { mergePrintHistory } from '../../domain/notebook/printHistory.js';

export { mergePrintHistory };

/**
 * Clés de configuration du professeur incluses dans le blob synchronisé.
 * Exclut volontairement les politiques autoritaires pilotées par la direction
 * (`timetableClock`, `evaluationPolicy`).
 */
export const SYNCABLE_KEYS = [
  'theme',
  'appTextSize',
  'applicationLocale',
  'establishmentName',
  'defaultTeacherName',
  'teacherPhone',
  'academyRegion',
  'educationProvince',
  'schoolYearStart',
  'printShowDescriptions',
  'screenDescriptionMode',
  'screenDescriptionTypes',
  'printDescriptionMode',
  'printDescriptionTypes',
  'contentNumbering',
  'selectedCycles',
  'selectedSubjects',
  'showAllCycles',
  'showAllSubjects',
  'hasCompletedWelcome',
  'schedules',
  'timetable',
  'dashboardClassOrder',
  'notificationSettings',
  'notificationDismissals',
  'absences',
  'assessmentDates',
  'assessmentAbsences',
  'assessmentDocuments',
  'assessmentParticipants',
  'classRosters',
  'pedagogicalEvents',
  'manualAssessments',
  'removedAssessments',
  'assessmentOrder',
  'sessionRemarkOverrides',
  'printHistory',
  'absenceRemarks',
] as const;

export type SyncableSettingKey = typeof SYNCABLE_KEYS[number];

export function extractSyncableSettings(config: Partial<AppConfig>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const record = config as Record<string, unknown>;
  for (const key of SYNCABLE_KEYS) {
    if (record[key] !== undefined) {
      out[key] = record[key];
    }
  }
  return out;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value);

/**
 * Protège les dates d'évaluation imposées par la direction jusqu'à ce qu'un
 * réglage professeur postérieur au filigrane vienne les modifier.
 */
export function mergeAdminAssessmentDates(
  incoming: Record<string, unknown> | undefined,
  existing: Record<string, unknown> | undefined,
  watermarks: Record<string, string>,
  submittedAt: string,
): { assessmentDates: Record<string, unknown>; watermarks: Record<string, string> } {
  const assessmentDates: Record<string, unknown> = isRecord(incoming) ? { ...incoming } : {};
  const existingMap: Record<string, unknown> = isRecord(existing) ? existing : {};
  const nextWatermarks: Record<string, string> = { ...watermarks };
  const submittedMs = Date.parse(submittedAt);

  for (const [classId, watermark] of Object.entries(nextWatermarks)) {
    const watermarkMs = Date.parse(watermark);
    if (!Number.isFinite(watermarkMs)) {
      delete nextWatermarks[classId];
      continue;
    }
    if (!Number.isFinite(submittedMs) || submittedMs <= watermarkMs) {
      if (existingMap[classId] !== undefined) {
        assessmentDates[classId] = existingMap[classId];
      } else {
        delete assessmentDates[classId];
      }
    } else {
      delete nextWatermarks[classId];
    }
  }

  return { assessmentDates, watermarks: nextWatermarks };
}
