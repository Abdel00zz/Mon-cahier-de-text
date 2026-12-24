import type { SessionScheduleStatus } from '../calendar/sessionScheduleStatus';
import type { AdminMessage, ClassInfo, LessonsData } from '../../types';
import type { HolidayCalendar } from '../calendar/calendar';
import { diagnosePedagogicalState } from '../intelligence/pedagogicalBrain';
import { pendingAdminMessages } from '../messages/conversation';
import { guidanceAction, guidanceFromDiagnosis, type GuidanceAction, type GuidanceConfig } from './classGuidance';
import { decideCompanion, isServiceDecision, type CompanionDecision, type CompanionNotificationPrompt, type CompanionSignals } from './companionDecision';
import { resolvePedagogicalBehavior, type PedagogicalBehavior } from './companionPedagogicalBehavior';
import { orderCompanionClasses, resolveContentSuggestion } from './contentSuggestion';
import { companionCalendarNotice } from './companionCalendar';
import { companionHelpReference } from './companionHelp';
import type { NotebookActivity } from './notebookActivity';
import { createNotebookSnapshot } from './notebookSnapshot';
import { recordedSessionDates } from './notebookFollowup';
import { locateFinding } from '../notebook/notebookPlace';
import { pedagogicalTasks } from './pedagogicalTasks';
import { isShareMoment } from './shareMoment';

type ServiceSignals = Omit<
  CompanionSignals,
  'guidance' | 'hasContentSuggestion' | 'hasShareMoment' | 'hasNotebookReader' | 'calendarNotice' | 'pwaInstallRequired' | 'notificationPrompt'
>;
export interface CompanionBrainInput {
  classes: readonly ClassInfo[];
  config: GuidanceConfig;
  calendar: HolidayCalendar;
  today: string;
  now: number;
  services: ServiceSignals;
  preferredClassId?: string;
  visibleClassIds?: readonly string[];
  activeSessionClassIds?: readonly string[];
  scheduleStatusByClassId?: ReadonlyMap<string, SessionScheduleStatus>;
  selectedTaskId?: string;
  readLessons?: (id: string) => LessonsData;
  readActivity?: (id: string) => NotebookActivity | undefined;
  offersEnabled: boolean;
  messageHistory?: readonly AdminMessage[];
  contactedClassIds?: ReadonlySet<string>;
  ignoredClassIds?: ReadonlySet<string>;
  pwaInstallRequired?: boolean;
  notificationPrompt?: CompanionNotificationPrompt;
  skippedTaskIds?: ReadonlySet<string>;
  skippedMessageKeys?: ReadonlySet<string>;
  /** Proposer « Recommander à un collègue » quand la semaine est bien tenue. */
  shareEnabled?: boolean;
  /** Dernière journée où une offre a été lue (mémoire) : pas de recommandation dans les 14 jours. */
  lastOfferDay?: string;
}
/** Point du jour quand rien n'est à corriger : des données réelles plutôt qu'un « tout va bien » figé. */
export interface CompanionBriefing {
  nextSession?: { classId: string; className: string; label: string };
  pace?: { classId: string; className: string; itemsPerSession: number; availableSessions: number; teachingEnd: string; projectedFinish?: string };
  checkedClasses: number;
}
export type CompanionAction =
  | GuidanceAction
  | { type: 'install-app' | 'retry-sync' | 'retry-inbox' | 'read-reply' | 'request-content' | 'share-app' | 'none' }
  | { type: 'enable-notifications'; mode: CompanionNotificationPrompt };

function selectAction(decision: CompanionDecision, fallback: GuidanceAction, checking: boolean, isStandby = false): CompanionAction {
  switch (decision.kind) {
    case 'install-app': return { type: 'install-app' };
    case 'enable-notifications': return { type: 'enable-notifications', mode: decision.mode };
    case 'sync-error': return { type: 'retry-sync' };
    case 'inbox-error': return { type: 'retry-inbox' };
    case 'reply': return { type: 'read-reply' };
    case 'offer': return { type: 'request-content' };
    case 'share': return { type: 'share-app' };
    case 'guidance': return checking || isStandby ? { type: 'none' } : fallback;
    default: return { type: 'none' };
  }
}

type ObservationInput = Pick<CompanionBrainInput, 'classes' | 'config' | 'calendar' | 'today' | 'now'
  | 'readLessons' | 'activeSessionClassIds' | 'preferredClassId'> & { loading: boolean };

/** The costly notebook pass is independent of inbox updates, device prompts and navigation. */
export function observeCompanionNotebooks(input: ObservationInput) {
  const snapshot = createNotebookSnapshot(input.readLessons);
  const { loading } = input;
  const ordered = orderCompanionClasses(input.classes, input.preferredClassId, input.now);
  const diagnosis = diagnosePedagogicalState({
    classes: ordered, config: input.config,
    preferredClassId: input.preferredClassId, activeSessionClassIds: input.activeSessionClassIds,
    readLessons: snapshot.read, notebooksLoading: loading, calendar: input.calendar, today: input.today,
    inspectDuringSession: true,
  });
  const rawTasks = loading ? [] : pedagogicalTasks(diagnosis, input.preferredClassId);
  const live = rawTasks.find(task => task.guidance.step === 'active-session')?.guidance;
  if (live?.step === 'active-session' && !diagnosis.unreadableNotebookClasses?.some(c => c.id === live.classId)) {
    const source = snapshot.reads.get(live.classId);
    if (source?.status === 'read') {
      live.notebook = diagnosis.emptyNotebookClasses.some(c => c.id === live.classId) ? 'empty'
        : recordedSessionDates(source.lessons).includes(input.today) ? 'dated-today' : 'has-content';
    }
  }
  // Un défaut signalé sans dire où il est oblige à relire tout le cahier.
  for (const { guidance, evidence } of rawTasks) {
    const finding = guidance.step === 'notebook-issue' ? { path: evidence.samplePath }
      : guidance.step === 'planning-conflict' && guidance.conflictKind === 'session-unavailable' ? { date: guidance.sampleDate } : undefined;
    if (!finding || !('classId' in guidance)) continue;
    const source = snapshot.reads.get(guidance.classId);
    const at = source?.status === 'read' ? locateFinding(source.lessons, finding) : undefined;
    if (at && (guidance.step === 'notebook-issue' || guidance.step === 'planning-conflict')) guidance.at = at;
  }
  if (!loading && !snapshot.read && diagnosis.targetClass) rawTasks.push({
    id: '_global:reader-unavailable', priority: 55,
    guidance: { step: 'notebook-unavailable', classId: diagnosis.targetClass.id, className: diagnosis.targetClass.name, remaining: 1 },
    evidence: { rule: 'reader-unavailable', occurrences: 1 },
  });
  return { diagnosis, rawTasks, snapshot, loading, ordered };
}

export function createCompanionEvaluation(input: Omit<CompanionBrainInput, 'selectedTaskId'>, observation = observeCompanionNotebooks({
  ...input, loading: input.services.authenticated && (input.services.transfer === 'pulling' || input.services.transfer === 'notebooks'),
})) {
  const { diagnosis, rawTasks, snapshot, loading, ordered } = observation;
  const visible = new Set(input.visibleClassIds);
  const classRank = new Map(ordered.map((item, index) => [item.id, index]));
  const rank = (task: (typeof rawTasks)[number]) => {
    const id = 'classId' in task.guidance ? task.guidance.classId : '';
    return (id === input.preferredClassId ? -2 : visible.has(id) ? -1 : 0) * (ordered.length + 1) + (classRank.get(id) ?? ordered.length);
  };
  const tasks = rawTasks.filter(task => !input.skippedTaskIds?.has(task.id))
    .sort((a, b) => b.priority - a.priority || rank(a) - rank(b) || a.id.localeCompare(b.id));
  // Browsing findings only re-ranks this captured observation; it never re-reads local JSON.
  return (selectedTaskId?: string) => {
    // La séance en cours passe d'abord ; un point que l'enseignant touche s'explique quand même, sans attendre
    // la sonnerie. Une tâche corrigée ou supprimée disparaît d'elle-même.
    const chosenTask = tasks.find(task => task.id === selectedTaskId);
    const currentTask = chosenTask ?? tasks[0];
    const allTasksSkipped = rawTasks.length > 0 && tasks.length === 0;
    const targetClass = diagnosis.targetClass ?? input.classes[0];
    const skippedFallback = targetClass
      ? { step: 'standby' as const, classId: targetClass.id, className: targetClass.name, skippedCount: rawTasks.length }
      : { step: 'standby' as const, classId: '', className: '', skippedCount: rawTasks.length };
    let guidance: import('./classGuidance').ClassGuidance = currentTask?.guidance ?? (allTasksSkipped ? skippedFallback : guidanceFromDiagnosis(diagnosis));
    const upcoming = !allTasksSkipped && input.scheduleStatusByClassId ? input.classes
      .map(classInfo => ({ classInfo, status: input.scheduleStatusByClassId!.get(classInfo.id) }))
      .filter(item => item.status && ['paused', 'starting_soon'].includes(item.status.state))
      .sort((a, b) => (a.status!.dayOffset ?? 999) - (b.status!.dayOffset ?? 999)
        || (a.status!.startMin ?? 9999) - (b.status!.startMin ?? 9999))[0] : undefined;
    const readyGuidance = guidance.step === 'ready' ? guidance : undefined;
    if (readyGuidance && upcoming?.status) {
      guidance = { step: 'next-session', classId: upcoming.classInfo.id, className: upcoming.classInfo.name, scheduleLabel: upcoming.status.label };
    }
    const calendarTarget = 'classId' in guidance ? input.classes.find(item => item.id === guidance.classId) : undefined;
    const relevantCalendar = guidance.step === 'ready' || guidance.step === 'notebook-empty'
      ? companionCalendarNotice(input.calendar, input.today, input.config, calendarTarget) : undefined;
    const rawCalendarNotice = guidance.step === 'ready' ? relevantCalendar : undefined;
    const calendarKey = rawCalendarNotice ? `calendar:${rawCalendarNotice.kind}:${rawCalendarNotice.start}:${rawCalendarNotice.name}` : undefined;
    const calendarNotice = calendarKey && input.skippedMessageKeys?.has(calendarKey) ? undefined : rawCalendarNotice;
    const servicesReady = input.services.online && (!input.services.authenticated ||
      (input.services.syncStatus === 'synced' && input.services.inboxLoaded && !input.services.inboxFailed && input.services.transfer !== 'failed'));
    const candidate = guidance.step === 'ready' && !relevantCalendar && input.offersEnabled && !loading && servicesReady ? resolveContentSuggestion({
      classes: input.classes, readLessons: snapshot.read, readActivity: input.readActivity,
      preferredClassId: input.preferredClassId, visibleClassIds: input.visibleClassIds,
      messages: input.messageHistory, contactedClassIds: input.contactedClassIds, ignoredClassIds: input.ignoredClassIds, now: input.now,
    }) : undefined;
    const filteredMessages = input.skippedMessageKeys?.size
      ? input.services.messages.filter(msg => !input.skippedMessageKeys!.has(`reply:${msg.id}`))
      : input.services.messages;
    const effectiveNotificationPrompt = loading || input.skippedMessageKeys?.has('enable-notifications')
      ? undefined
      : input.notificationPrompt;
    const decision: CompanionDecision = chosenTask ? { kind: 'guidance' } : decideCompanion({
      ...input.services,
      messages: filteredMessages,
      guidance,
      calendarNotice,
      hasNotebookReader: Boolean(snapshot.read),
      hasContentSuggestion: Boolean(candidate),
      hasShareMoment: guidance.step === 'ready' && !candidate && !relevantCalendar && shareAllowed(input)
        && isShareMoment(input.classes, snapshot.read, input.today, input.now),
      pwaInstallRequired: input.pwaInstallRequired && !input.skippedMessageKeys?.has('install-app'),
      notificationPrompt: effectiveNotificationPrompt,
    });
    const isInstallApp = decision.kind === 'install-app';
    const isEnableNotifications = decision.kind === 'enable-notifications';
    const isDeviceSetup = isInstallApp || isEnableNotifications;
    const reply = decision.kind === 'reply' ? decision.reply : undefined;
    const selectedTask = decision.kind === 'guidance' ? currentTask : undefined;
    const contentSuggestion = decision.kind === 'offer' ? candidate : undefined;
    const targetId = decision.kind === 'reply' ? reply?.classId : decision.kind === 'offer' ? contentSuggestion?.target.id
      : (decision.kind === 'guidance' || decision.kind === 'calendar') && 'classId' in guidance ? guidance.classId : undefined;
    const target = input.classes.find(item => item.id === targetId);
    const serviceError = decision.kind === 'sync-error' || decision.kind === 'inbox-error';
    const service = isServiceDecision(decision.kind);
    const guidanceProblem = decision.kind === 'guidance' && (
      guidance.step === 'notebook-unavailable'
      || guidance.step === 'notebook-issue'
      || guidance.step === 'evaluation-conflict'
      || guidance.step === 'planning-conflict'
      || guidance.step === 'roster-incomplete'
      || guidance.step === 'notebook-followup'
    );
    const canContactTeam = input.services.authenticated && (serviceError || guidanceProblem);
    const pendingTasks = tasks.filter(task => task.guidance.step !== 'active-session');
    const unreadReplies = input.services.authenticated ? pendingAdminMessages(filteredMessages).length : 0;
    // Installer l'app ou activer les rappels reste facultatif : ce n'est jamais compté comme un problème.
    const attentionCount = pendingTasks.length + unreadReplies + Number(serviceError);
    let behavior: PedagogicalBehavior = resolvePedagogicalBehavior(guidance);
    if (isDeviceSetup) {
      behavior = { problemCount: attentionCount, severity: 'minor', mood: 'attentive', robotAction: 'waiting',
        antennaFlash: false, headRoundness: 90, autoSleepMs: 30000 };
    } else if (service) {
      behavior = { problemCount: attentionCount, severity: serviceError ? 'critical' : 'minor',
        mood: serviceError ? 'sad' : 'attentive', robotAction: serviceError ? 'failure' : 'waiting',
        antennaFlash: serviceError, headRoundness: serviceError ? 55 : 90, autoSleepMs: serviceError ? 0 : 30000 };
    } else if (reply) {
      behavior = { ...behavior, robotAction: 'inspect', antennaFlash: false };
    }
    const index = selectedTask ? tasks.indexOf(selectedTask) : -1;
    const browsable = !isDeviceSetup && decision.kind === 'guidance' && guidance.step !== 'active-session' && index >= 0 && tasks.length > 1;
    const nextTaskId = browsable ? tasks[(index + 1) % tasks.length].id : undefined;
    const pace = diagnosis.paceForecasts?.find(item => item.classInfo.id === (readyGuidance?.classId ?? input.preferredClassId))
      ?? diagnosis.paceForecasts?.[0];
    const briefing: CompanionBriefing | undefined = decision.kind === 'guidance' && (guidance.step === 'ready' || guidance.step === 'next-session') ? {
      ...(guidance.step === 'next-session' ? { nextSession: { classId: guidance.classId, className: guidance.className, label: guidance.scheduleLabel } } : {}),
      ...(pace ? { pace: { classId: pace.classInfo.id, className: pace.classInfo.name, itemsPerSession: pace.itemsPerSession,
        availableSessions: pace.availableSessions, teachingEnd: pace.teachingEnd, projectedFinish: pace.projectedFinish } } : {}),
      checkedClasses: [...snapshot.reads.values()].filter(value => value.status === 'read').length,
    } : undefined;
    const skipKey = decision.kind === 'share' ? 'share'
      : isInstallApp ? 'install-app'
      : isEnableNotifications ? 'enable-notifications'
      : decision.kind === 'offer' && contentSuggestion ? `offer:${contentSuggestion.target.id}`
      : decision.kind === 'calendar' && calendarKey ? calendarKey
      : decision.kind === 'reply' && reply ? `reply:${reply.id}`
      : selectedTask && guidance.step !== 'active-session' ? `task:${selectedTask.id}`
      : undefined;
    const canSkip = skipKey !== undefined;
    const coverage = {
      total: input.classes.length,
      read: [...snapshot.reads.values()].filter(value => value.status === 'read').length,
      unavailable: [...snapshot.reads.values()].filter(value => value.status === 'unavailable').length,
      state: loading ? 'loading' as const : !snapshot.read ? 'disconnected' as const
        : snapshot.reads.size < input.classes.length || diagnosis.unreadableNotebookClasses?.length ? 'partial' as const : 'complete' as const,
    };
    return {
      diagnosis, tasks, selectedTask, guidance, decision, contentSuggestion, target, coverage,
      canContactTeam,
      canSkip,
      skipKey,
      action: selectAction(decision, guidanceAction(guidance), guidance.step === 'checking', guidance.step === 'standby'),
      behavior: { ...behavior, problemCount: attentionCount }, nextTaskId, briefing,
      attentionKey: isInstallApp ? 'install-app'
        : isEnableNotifications ? `enable-notifications:${decision.mode}`
        : service ? serviceError ? decision.kind : undefined : reply?.id
        ?? (decision.kind === 'guidance' && selectedTask && guidance.step !== 'active-session'
          ? `${selectedTask.id}:${selectedTask.evidence.occurrences}:${guidance.step === 'notebook-followup' ? guidance.lastSessionDate ?? 'first' : selectedTask.evidence.samplePath ?? ''}` : undefined),
      calendarNotice: decision.kind === 'calendar' ? decision.notice : undefined,
      showTips: !isDeviceSetup && decision.kind === 'guidance' && guidance.step === 'ready',
      helpReference: isDeviceSetup ? undefined : companionHelpReference(decision, guidance),
      // Explanations can be inspected without exposing text, names of pupils or provider secrets.
      trace: { rule: isInstallApp ? 'install-app' : isEnableNotifications ? 'enable-notifications' : selectedTask && decision.kind === 'guidance' ? selectedTask.evidence.rule : decision.kind,
        evidence: !isDeviceSetup && selectedTask && decision.kind === 'guidance' ? selectedTask.evidence : undefined,
        pending: pendingTasks.length, observedAt: input.now },
    };
  };
}

/** Recommander l'app reste rare : jamais reporté, jamais juste après une offre de contenu. */
function shareAllowed(input: CompanionBrainInput): boolean {
  if (!input.shareEnabled || input.skippedMessageKeys?.has('share')) return false;
  if (!input.lastOfferDay) return true;
  return Date.parse(`${input.today}T12:00:00Z`) - Date.parse(`${input.lastOfferDay}T12:00:00Z`) >= 14 * 86_400_000;
}

export function evaluateCompanion(input: CompanionBrainInput) {
  return createCompanionEvaluation(input)(input.selectedTaskId);
}
export type CompanionBrainSnapshot = ReturnType<typeof evaluateCompanion>;
