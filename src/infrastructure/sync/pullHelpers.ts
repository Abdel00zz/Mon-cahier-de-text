import { dequal } from 'dequal';
import { assignClassColors } from '../../domain/classes/classColors';
import { mergeClassMetadata } from '../../domain/classes/classMetadata';
import { reconcileClassRosters } from '../../domain/evaluations/classRosterSync';
import { mergePedagogicalDocuments } from '../../domain/evaluations/documentSync';
import { rostersForClasses } from '../../domain/evaluations/studentRoster';
import { mergePrintHistory } from '../../domain/notebook/printHistory';
import { revisionOf } from '../../domain/sync/revisions';
import { mergeRecords, type MergePreference } from '../../domain/sync/threeWayMerge';
import type {
  AppConfig,
  ClassInfo,
  ClassRoster,
  ClassSchedule,
  ContentDirection,
  EvaluationPolicy,
  LessonsData,
  TimetableClockPolicy,
  TimetableEntry,
} from '../../types';
import type { SyncClassMetaEntry, SyncMeta } from './syncBus';
import { extractSyncableSettings, mergeAdminAssessmentDates, SYNCABLE_KEYS } from './syncSettings';
import { requestSyncJson, SyncRequestError } from './syncTransport';

export interface ServerClassesBlob {
  classes?: ClassInfo[];
  schedules?: ClassSchedule[];
  timetable?: TimetableEntry[];
  settings?: Record<string, unknown>;
  settingsUpdatedAt?: string;
  settingsRev?: number;
  classMeta?: Record<string, { updatedAt: string; rev?: number }>;
  adminClassOverrides?: Record<string, ClassInfo>;
  adminLessonsUpdatedAt?: Record<string, string>;
  adminAssessmentDatesUpdatedAt?: Record<string, string>;
  deletedClasses?: Record<string, { deletedAt: string }>;
  updatedAt?: string;
  timetableClock?: TimetableClockPolicy;
  evaluationPolicy?: EvaluationPolicy;
  revision?: string;
}

export interface ServerLessonsBlob {
  lessonsData: LessonsData;
  contentDirection?: ContentDirection;
  updatedAt?: string;
  rev?: number;
}

export interface PullDecision {
  serverClass: ClassInfo;
  serverUpdatedAt: string;
  localIndex: number;
  action: 'apply' | 'merge' | 'requeue' | 'keep';
  conflict: boolean;
  serverIsNewer: boolean;
}

const CONFLICT_BACKUP_PREFIX = 'cdt_conflict_backup_v1_';

export function backupConflictVersion(classId: string, lessonsData: LessonsData, side: 'local' | 'cloud'): void {
  if (typeof localStorage === 'undefined') return;
  try {
    const key = `${CONFLICT_BACKUP_PREFIX}${classId}`;
    const existingRaw = localStorage.getItem(key);
    const existing = existingRaw ? (JSON.parse(existingRaw) as unknown[]) : [];
    const list = Array.isArray(existing) ? existing : [];
    list.unshift({ side, savedAt: new Date().toISOString(), lessonsData });
    localStorage.setItem(key, JSON.stringify(list.slice(0, 3)));
  } catch {
    /* ignore quota errors for conflict backups */
  }
}

export async function fetchLessonsBlob(
  classId: string,
  owner: string,
  signal?: AbortSignal,
): Promise<ServerLessonsBlob | null> {
  try {
    return await requestSyncJson<ServerLessonsBlob>(
      `/api/sync?classId=${encodeURIComponent(classId)}`,
      {
        credentials: 'same-origin',
        headers: { 'X-Workspace-Owner': owner },
        signal,
      },
      25_000,
    );
  } catch (error) {
    if (error instanceof SyncRequestError && error.status === 404) return null;
    throw error;
  }
}

export function mergeRemoteClassList(
  localVisibleClasses: ClassInfo[],
  rawLocalCount: number,
  server: ServerClassesBlob,
): { mergedClasses: ClassInfo[]; localChanged: boolean; metadataNeedsPush: boolean } {
  const serverById = new Map((server.classes ?? []).map(item => [item.id, item]));
  const overrides = server.adminClassOverrides ?? {};
  let localChanged = rawLocalCount !== localVisibleClasses.length;
  let metadataNeedsPush = false;

  const mergedClasses = localVisibleClasses.map(localClass => {
    const serverClass = serverById.get(localClass.id);
    if (!serverClass) {
      metadataNeedsPush = true;
      return localClass;
    }
    const adminOverride = overrides[localClass.id];
    const merged = mergeClassMetadata(localClass, serverClass, adminOverride, 'incoming');
    if (!dequal(merged, localClass)) localChanged = true;
    if (!dequal(merged, serverClass)) metadataNeedsPush = true;
    return merged;
  });

  return { mergedClasses: assignClassColors(mergedClasses), localChanged, metadataNeedsPush };
}

const parseMs = (value?: string): number => {
  if (!value) return 0;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? ms : 0;
};

export function computePullDecisions(
  server: ServerClassesBlob,
  mergedClasses: ClassInfo[],
  deletedIds: ReadonlySet<string>,
  syncMeta: SyncMeta,
  queuedClassIds: ReadonlySet<string>,
): PullDecision[] {
  const decisions: PullDecision[] = [];
  const serverClasses = server.classes ?? [];

  for (const serverClass of serverClasses) {
    if (deletedIds.has(serverClass.id)) continue;
    const localIndex = mergedClasses.findIndex(item => item.id === serverClass.id);
    const meta = syncMeta[serverClass.id];
    const serverMeta = server.classMeta?.[serverClass.id];
    const serverUpdatedAt = serverMeta?.updatedAt ?? server.updatedAt ?? '';
    const serverRev = revisionOf(serverMeta?.rev);
    const knownRev = revisionOf(meta?.rev);
    const isDirty = queuedClassIds.has(serverClass.id);
    const adminWatermark = server.adminLessonsUpdatedAt?.[serverClass.id];

    if (localIndex === -1) {
      decisions.push({ serverClass, serverUpdatedAt, localIndex, action: 'apply', conflict: false, serverIsNewer: true });
      continue;
    }

    if (adminWatermark && (!meta?.localUpdatedAt || parseMs(meta.localUpdatedAt) <= parseMs(adminWatermark))) {
      decisions.push({ serverClass, serverUpdatedAt, localIndex, action: 'apply', conflict: isDirty, serverIsNewer: true });
      continue;
    }

    const remoteChanged =
      (serverRev > 0 && serverRev > knownRev) ||
      (serverUpdatedAt !== '' && parseMs(serverUpdatedAt) > parseMs(meta?.lastSyncedAt));

    if (isDirty) {
      if (remoteChanged) {
        decisions.push({ serverClass, serverUpdatedAt, localIndex, action: 'merge', conflict: false, serverIsNewer: true });
      } else {
        decisions.push({ serverClass, serverUpdatedAt, localIndex, action: 'requeue', conflict: false, serverIsNewer: false });
      }
      continue;
    }

    if (remoteChanged) {
      decisions.push({ serverClass, serverUpdatedAt, localIndex, action: 'apply', conflict: false, serverIsNewer: true });
    } else {
      decisions.push({ serverClass, serverUpdatedAt, localIndex, action: 'keep', conflict: false, serverIsNewer: false });
    }
  }

  return decisions;
}

export function reconcilePulledSettings(
  localConfig: AppConfig,
  server: ServerClassesBlob,
  deletedIds: ReadonlySet<string>,
  settingsSyncMeta: SyncClassMetaEntry,
  mergedClasses: ClassInfo[],
  _readLessons: (classId: string) => LessonsData,
  settingsBase?: Record<string, unknown>,
): {
  nextConfig: AppConfig;
  configChanged: boolean;
  appliedSettingsAt?: string;
  appliedSettingsRev?: number;
  settingsNeedPush: boolean;
} {
  const remoteSettings: Record<string, unknown> = { ...(server.settings ?? {}) };
  if (Array.isArray(server.schedules)) {
    remoteSettings.schedules = server.schedules.filter(item => !deletedIds.has(item.classId));
  }
  if (Array.isArray(server.timetable)) {
    remoteSettings.timetable = server.timetable.filter(item => !deletedIds.has(item.classId));
  }

  const remoteAt = server.settingsUpdatedAt ?? server.updatedAt ?? '';
  const remoteRev = server.settingsRev;
  const knownRev = revisionOf(settingsSyncMeta.rev);
  const localMs = parseMs(settingsSyncMeta.localUpdatedAt);
  const remoteMs = parseMs(remoteAt);
  const hasRemoteSettings = Object.keys(remoteSettings).length > 0 || remoteAt !== '';

  if (!hasRemoteSettings) {
    return { nextConfig: localConfig, configChanged: false, settingsNeedPush: false };
  }

  const isFreshDevice = !settingsSyncMeta.lastSyncedAt && !settingsSyncMeta.localUpdatedAt && localConfig.hasCompletedWelcome !== true;
  const localSyncable = extractSyncableSettings(localConfig);
  const prefer: MergePreference = isFreshDevice || remoteMs > localMs || (remoteRev !== undefined && remoteRev > knownRev && localMs <= parseMs(settingsSyncMeta.lastSyncedAt))
    ? 'remote'
    : 'local';

  let mergedSyncable: Record<string, unknown>;
  if (isFreshDevice) {
    mergedSyncable = { ...localSyncable, ...remoteSettings };
  } else {
    const baseRecord = settingsBase ?? {};
    mergedSyncable = mergeRecords(baseRecord, localSyncable, remoteSettings, prefer, 2).merged;
  }

  // Authoritative admin assessment date watermarks always protect remote admin dates
  if (server.adminAssessmentDatesUpdatedAt && Object.keys(server.adminAssessmentDatesUpdatedAt).length > 0) {
    const protectedDates = mergeAdminAssessmentDates(
      mergedSyncable.assessmentDates as Record<string, unknown> | undefined,
      remoteSettings.assessmentDates as Record<string, unknown> | undefined,
      server.adminAssessmentDatesUpdatedAt,
      settingsSyncMeta.localUpdatedAt ?? '',
    );
    mergedSyncable.assessmentDates = protectedDates.assessmentDates;
  }

  // Merge pedagogical documents and print history losslessly
  const preferredDocSource = prefer === 'remote' ? remoteSettings : localSyncable;
  const otherDocSource = prefer === 'remote' ? localSyncable : remoteSettings;
  const docMerged = mergePedagogicalDocuments(preferredDocSource, otherDocSource);
  if (docMerged.assessmentDocuments !== undefined) mergedSyncable.assessmentDocuments = docMerged.assessmentDocuments;
  if (docMerged.pedagogicalEvents !== undefined) mergedSyncable.pedagogicalEvents = docMerged.pedagogicalEvents;

  const validClassIds = new Set(mergedClasses.map(item => item.id));
  const mergedPrintHistory = mergePrintHistory(localSyncable.printHistory, remoteSettings.printHistory, validClassIds);
  if (mergedPrintHistory !== undefined) mergedSyncable.printHistory = mergedPrintHistory;

  const reconciledRosters = rostersForClasses(
    reconcileClassRosters(
      localSyncable.classRosters as Record<string, ClassRoster> | undefined,
      remoteSettings.classRosters as Record<string, ClassRoster> | undefined,
    ),
    Array.from(validClassIds),
  );
  if (Object.keys(reconciledRosters).length > 0 || localSyncable.classRosters || remoteSettings.classRosters) {
    mergedSyncable.classRosters = reconciledRosters;
  }

  let nextConfig: AppConfig = { ...localConfig };
  for (const key of SYNCABLE_KEYS) {
    if (mergedSyncable[key] !== undefined) {
      (nextConfig as unknown as Record<string, unknown>)[key] = mergedSyncable[key];
    }
  }

  const configChanged = !dequal(localConfig, nextConfig);
  const settingsNeedPush = !isFreshDevice && !dequal(mergedSyncable, remoteSettings);

  return {
    nextConfig,
    configChanged,
    appliedSettingsAt: remoteAt || undefined,
    appliedSettingsRev: remoteRev,
    settingsNeedPush,
  };
}
