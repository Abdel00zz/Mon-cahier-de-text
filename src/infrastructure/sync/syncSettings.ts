import type { AppConfig, PrintHistoryRecord } from '../../types';

/**
 * Keys from AppConfig that are synced across devices for a teacher account.
 * Administrative overrides (timetableClock, evaluationPolicy) are explicitly excluded.
 */
export const SYNCABLE_KEYS: ReadonlyArray<keyof AppConfig> = [
    'establishmentName',
    'defaultTeacherName',
    'academyRegion',
    'educationProvince',
    'schoolYearStart',
    'theme',
    'palette',
    'fontPreset',
    'appTextSize',
    'applicationLocale',
    'selectedCycles',
    'selectedSubjects',
    'timetable',
    'schedules',
    'absences',
    'absenceRemarks',
    'assessmentDates',
    'assessmentAbsences',
    'assessmentDocuments',
    'manualAssessments',
    'removedAssessments',
    'pedagogicalActivities',
    'sessionRemarkOverrides',
    'classRosters',
    'notificationSettings',
    'printDescriptionMode',
    'printDescriptionTypes',
    'contentNumbering',
    'dashboardClassOrder',
    'printHistory',
    'hasCompletedOnboarding',
    'hideAssessmentNotice',
];

export type SyncableSettings = Partial<Pick<AppConfig, (typeof SYNCABLE_KEYS)[number]>>;

export function extractSyncableSettings(config: Partial<AppConfig>): SyncableSettings {
    const out: Record<string, unknown> = {};
    for (const key of SYNCABLE_KEYS) {
        if (config[key] !== undefined) {
            out[key] = config[key];
        }
    }
    return out as SyncableSettings;
}

/**
 * Merges assessment dates while respecting administrative watermarks so an offline
 * device cannot overwrite an assessment date imposed by administration.
 */
export function mergeAdminAssessmentDates(
    incoming: Record<string, unknown> | undefined,
    existing: Record<string, unknown> | undefined,
    watermarks: Record<string, string> | undefined,
    incomingUpdatedAt: string,
): {
    assessmentDates: Record<string, Record<string, string>>;
    watermarks: Record<string, string>;
} {
    const incomingTyped = incoming as Record<string, Record<string, string>> | undefined;
    const existingTyped = existing as Record<string, Record<string, string>> | undefined;
    const nextDates: Record<string, Record<string, string>> = {};
    const nextWatermarks: Record<string, string> = { ...(watermarks ?? {}) };

    const classIds = new Set([
        ...Object.keys(existingTyped ?? {}),
        ...Object.keys(incomingTyped ?? {}),
    ]);

    for (const classId of classIds) {
        const watermark = nextWatermarks[classId];
        const existingMap = existingTyped?.[classId];
        const incomingMap = incomingTyped?.[classId];
        if (watermark && incomingUpdatedAt <= watermark) {
            if (existingMap) nextDates[classId] = { ...existingMap };
            continue;
        }
        if (incomingMap) {
            nextDates[classId] = { ...incomingMap };
            if (watermark && incomingUpdatedAt > watermark) {
                delete nextWatermarks[classId];
            }
        } else if (existingMap) {
            nextDates[classId] = { ...existingMap };
        }
    }

    return { assessmentDates: nextDates, watermarks: nextWatermarks };
}

/**
 * Merges print history across devices, keeping the latest printed signatures and
 * filtering out deleted classes.
 */
export function mergePrintHistory(
    existing: Record<string, PrintHistoryRecord> | undefined,
    incoming: Record<string, PrintHistoryRecord> | undefined,
    validClassIds?: ReadonlySet<string>,
): Record<string, PrintHistoryRecord> {
    const out: Record<string, PrintHistoryRecord> = {};
    const keys = new Set([
        ...Object.keys(existing ?? {}),
        ...Object.keys(incoming ?? {}),
    ]);

    for (const classId of keys) {
        if (validClassIds && !validClassIds.has(classId)) continue;
        const a = existing?.[classId];
        const b = incoming?.[classId];
        if (!a && !b) continue;
        if (!a && b) {
            out[classId] = b;
            continue;
        }
        if (a && !b) {
            out[classId] = a;
            continue;
        }
        if (a && b) {
            const aTime = a.lastPrintedAt ?? '';
            const bTime = b.lastPrintedAt ?? '';
            const primary = bTime >= aTime ? b : a;
            const secondary = bTime >= aTime ? a : b;
            out[classId] = {
                lastPrintedAt: primary.lastPrintedAt ?? secondary.lastPrintedAt ?? null,
                signatures: {
                    ...(secondary.signatures ?? {}),
                    ...(primary.signatures ?? {}),
                },
                prefs: primary.prefs ?? secondary.prefs,
            };
        }
    }
    return out;
}
