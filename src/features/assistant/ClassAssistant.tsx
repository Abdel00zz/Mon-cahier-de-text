import type { SessionScheduleStatus } from '@/domain/calendar/sessionScheduleStatus';
import { useTeacherMessaging } from '@/state/TeacherMessagingContext';
import { conversationCopy } from '@/features/messages/conversationCopy';
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { AppConfig, AppLocale, ClassEvaluationEntry, ClassInfo, LessonsData } from '@/types';
import type { GuidanceConfig } from '@/domain/assistant/classGuidance';
import { isServiceDecision, resolveNotificationPrompt } from '@/domain/assistant/companionDecision';
import { shareApp } from '@/platform/shareApp';
import { defaultNotificationSettings } from '@/hooks/useConfigManager';
import { AssistantPopover } from './AssistantPopover';
import { PwaInstallModal } from './PwaInstallModal';
import { useCompanionRevision } from './useCompanionRevision';
import { useSyncProgress } from '@/hooks/useSyncProgress';
import { useSync } from '@/state/SyncContext';
import { isNetworkOnline } from '@/platform/networkStatus';
import { useNetworkOnline } from '@/hooks/useNetworkOnline';
import {
  getPwaInstallSnapshot,
  markPwaInstalled,
  setPwaGuideOpen,
  subscribePwaInstall,
  triggerPwaInstall,
} from '@/platform/pwaInstall';
import {
  getNotificationActivationSnapshot,
  openCompanionNotificationSettings,
  subscribeNotificationActivation,
  triggerCompanionNotificationActivation,
} from '@/platform/notificationActivation';
import { WhatsAppContact } from '@/features/messages/WhatsAppContact';
import { hasSupportWhatsApp } from '@/constants/support';
import { useMoroccoToday } from '@/hooks/useMoroccoToday';
import { readNotebookActivity } from '@/infrastructure/storage/companionActivity';
import { useCompanionGuide } from './useCompanionGuide';
import { getBundledCalendar, loadHolidayCalendar } from '@/domain/calendar/calendar';
import { createCompanionEvaluation, observeCompanionNotebooks, type CompanionAction } from '@/domain/assistant/companionBrain';
import { classGuidanceMessage, companionLabels } from './companionCopy';
import { requestNotebookTarget } from '@/state/notebookTarget';
import { companionClassName } from './companionClassName';
import { companionMessage } from './companionPresentation';
import { useCompanionMemory } from './useCompanionMemory';

const TeacherConversation = lazy(() => import('@/features/messages/TeacherConversation').then(module => ({ default: module.TeacherConversation })));

interface ClassAssistantProps {
  locale: AppLocale;
  classes: readonly ClassInfo[];
  config: GuidanceConfig;
  preferredClassId?: string;
  visibleClassIds?: readonly string[];
  activeSessionClassIds?: readonly string[];
  scheduleStatusByClassId?: ReadonlyMap<string, SessionScheduleStatus>;
  readLessons?: (classId: string) => LessonsData;
  onCreateClass: () => void;
  onOpenSchedule?: (classId: string) => void;
  onOpenNotifications?: () => void;
  onUpdateConfig?: (patch: Partial<AppConfig>) => void;
  onOpenClass: (classInfo: ClassInfo) => void;
  onOpenEvaluations?: (classInfo: ClassInfo, entry?: ClassEvaluationEntry) => void;
  onConfigureClass?: (classInfo: ClassInfo) => void;
}

/** Le compagnon branché au cerveau pédagogique central : adapte son comportement à l'état global. */
export function ClassAssistant({
  locale,
  classes,
  config,
  preferredClassId,
  visibleClassIds,
  activeSessionClassIds,
  scheduleStatusByClassId,
  readLessons,
  onCreateClass,
  onOpenSchedule,
  onOpenNotifications,
  onUpdateConfig,
  onOpenClass,
  onOpenEvaluations,
  onConfigureClass,
}: ClassAssistantProps) {
  const messaging = useTeacherMessaging();
  const { guide, openGuide, closeGuide } = useCompanionGuide(messaging?.owner);
  const copy = conversationCopy(locale);
  const labels = companionLabels(locale);
  const pwaState = useSyncExternalStore(subscribePwaInstall, getPwaInstallSnapshot, getPwaInstallSnapshot);
  const notificationState = useSyncExternalStore(
    subscribeNotificationActivation,
    getNotificationActivationSnapshot,
    getNotificationActivationSnapshot,
  );
  const notificationPrompt = useMemo(
    () =>
      resolveNotificationPrompt({
        supported: notificationState.supported,
        checking: notificationState.checking,
        pwaInstallRequired: pwaState.shouldAskInstall,
        permission: notificationState.permission,
        subscribed: notificationState.subscribed,
        notificationSettings: config.notificationSettings,
      }),
    [notificationState, pwaState.shouldAskInstall, config.notificationSettings],
  );
  const [contactOpen, setContactOpen] = useState(false);
  const [contactStarted, setContactStarted] = useState(false);
  const [contactedClasses, setContactedClasses] = useState<ReadonlySet<string>>(() => new Set());
  const [selectedTaskId, setSelectedTaskId] = useState<string>();
  const today = useMoroccoToday();
  const memory = useCompanionMemory(messaging?.owner, today);
  const { postponed } = memory;
  const [calendar, setCalendar] = useState(getBundledCalendar);
  const [contact, setContact] = useState<{ owner?: string; target?: Pick<ClassInfo, 'id' | 'name'>; context?: string; initialReplyTo?: string }>({});
  const revision = useCompanionRevision();
  const progress = useSyncProgress();
  const { syncStatus, syncNow } = useSync();
  const [recovering, setRecovering] = useState(false);
  const recovery = useRef<object | null>(null);
  useEffect(() => {
    recovery.current = null; setRecovering(false);
    setContactOpen(false); setContactStarted(false); setContact({});
    setContactedClasses(new Set());
    setSelectedTaskId(undefined);
    return () => { recovery.current = null; };
  }, [messaging?.owner]);
  useEffect(() => {
    let current = true;
    // Same shared request/cache as session notifications; no new Firebase subscription.
    void loadHolidayCalendar().then(value => { if (current) setCalendar(value); });
    return () => { current = false; };
  }, [today, revision]);
  const online = useNetworkOnline();
  const loading = Boolean(messaging?.enabled) && (progress.state === 'pulling' || progress.state === 'notebooks');
  const observation = useMemo(() => observeCompanionNotebooks({
    classes, config, calendar, today, now: Date.now(), preferredClassId, activeSessionClassIds, readLessons, loading,
  }), [classes, config, calendar, today, preferredClassId, activeSessionClassIds, readLessons, loading, revision, messaging?.owner]);
  const evaluate = useMemo(() => createCompanionEvaluation({
    classes, config, calendar, today, now: Date.now(), preferredClassId, visibleClassIds, activeSessionClassIds, scheduleStatusByClassId,
    readLessons, readActivity: readNotebookActivity, offersEnabled: hasSupportWhatsApp() && !postponed.offersPaused,
    messageHistory: messaging?.history, contactedClassIds: contactedClasses, ignoredClassIds: postponed.classIds,
    pwaInstallRequired: pwaState.shouldAskInstall, notificationPrompt,
    skippedTaskIds: postponed.taskIds,
    skippedMessageKeys: postponed.messageKeys,
    shareEnabled: true, lastOfferDay: postponed.lastOfferDay,
    services: { authenticated: Boolean(messaging?.enabled), online, syncStatus, transfer: progress.state,
      inboxLoaded: messaging?.loaded ?? false, inboxFailed: messaging?.failed ?? false, messages: messaging?.messages ?? [] },
  }, observation), [observation, classes, config, calendar, today, preferredClassId, visibleClassIds, activeSessionClassIds, scheduleStatusByClassId,
    readLessons, messaging?.owner, messaging?.enabled, messaging?.history, messaging?.loaded, messaging?.failed,
    messaging?.messages, contactedClasses, pwaState.shouldAskInstall, notificationPrompt, postponed,
    online, syncStatus, progress.state]);
  const brain = useMemo(() => evaluate(selectedTaskId), [evaluate, selectedTaskId]);
  const { decision, behavior, contentSuggestion } = brain;
  const reply = decision.kind === 'reply' ? decision.reply : undefined;
  const service = isServiceDecision(decision.kind) ? decision.kind : undefined;
  const serviceError = service === 'sync-error' || service === 'inbox-error';
  const message = companionMessage(brain, locale, today, recovering);
  const retry = async () => {
    if (recovery.current || !isNetworkOnline()) return;
    const attempt = {};
    recovery.current = attempt; setRecovering(true);
    try {
      if (brain.action.type === 'retry-sync') await syncNow();
      else if (brain.action.type === 'retry-inbox') await messaging?.refresh();
    } catch {
      // The shared sync/inbox store retains its error; no optimistic success message.
    } finally {
      if (recovery.current === attempt) { recovery.current = null; setRecovering(false); }
    }
  };
  const openContact = () => {
    setContact({ owner: messaging?.owner, target: service ? undefined : brain.target, initialReplyTo: reply?.id,
      context: !reply ? message.detail : undefined });
    setContactStarted(true);
    setContactOpen(true);
  };
  const handleSkipCurrentMessage = () => {
    if (!brain.skipKey) return;
    if (brain.selectedTask) setSelectedTaskId(brain.nextTaskId);
    memory.postpone(brain.skipKey);
  };
  const isContentOffer = decision.kind === 'offer' && Boolean(contentSuggestion);
  const proposal = contentSuggestion;
  const whatsapp = proposal ? <WhatsAppContact key={proposal.target.id} locale={locale} target={proposal.target}
    intent={proposal.evidence.empty ? 'create' : proposal.origin === 'predefined' ? 'adapt' : 'enrich'}
    onOpened={() => { setContactedClasses(current => new Set([...current, proposal.target.id])); memory.postpone(`offer:${proposal.target.id}`); }} /> : undefined;
  const hasMoreTasksAfterSkip = decision.kind === 'guidance' && Boolean(brain.selectedTask) && brain.tasks.length > 1;
  // Toutes les autres remarques, y compris pendant une séance : la plus urgente est au-dessus.
  const findings = useMemo(() => brain.tasks.filter(task => task.id !== brain.selectedTask?.id && task.guidance.step !== 'active-session')
    .map(({ id, guidance }) => {
      const { title, place } = classGuidanceMessage(guidance, locale);
      const name = 'className' in guidance ? companionClassName(guidance.className, locale) : '';
      return { id, title, hint: [name, place].filter(Boolean).join(' · ') };
    }), [brain.tasks, brain.selectedTask, locale]);
  const forgetSelection = useCallback(() => setSelectedTaskId(undefined), []);
  const runAction = (action: CompanionAction, note?: string) => {
    if (action.type === 'install-app') { void triggerPwaInstall(); }
    else if (action.type === 'share-app') {
      // Annuler la feuille de partage n'est pas un refus : le message reste disponible.
      void shareApp(locale).then(outcome => { if (outcome !== 'cancelled') memory.complete('share'); });
    }
    else if (action.type === 'enable-notifications') {
      if (action.mode === 'settings') {
        void openCompanionNotificationSettings(onOpenNotifications);
      } else {
        void triggerCompanionNotificationActivation({
          onEnableConfig: () => {
            onUpdateConfig?.({
              notificationSettings: {
                ...defaultNotificationSettings,
                ...(config.notificationSettings ?? {}),
                enabled: true,
                pushEnabled: true,
              },
            });
          },
          onOpenSettings: onOpenNotifications,
        });
      }
    }
    else if (action.type === 'retry-sync' || action.type === 'retry-inbox') { void retry(); }
    else if (action.type === 'read-reply') openContact();
    else if (action.type === 'create-class') onCreateClass();
    else if (action.type === 'schedule') onOpenSchedule?.(action.classId);
    else if (action.type === 'open-class') {
      const target = classes.find(item => item.id === action.classId);
      // Le cahier s'ouvre sur la ligne en cause, avec l'explication sous les yeux.
      if (target && action.focusKey) requestNotebookTarget({ classId: target.id, key: action.focusKey, note });
      if (target) onOpenClass(target);
    } else if (action.type === 'open-evaluations') {
      const target = classes.find(item => item.id === action.classId);
      if (target) {
        if (onOpenEvaluations) onOpenEvaluations(target, action.entry);
        else onOpenClass(target);
      }
    } else if (action.type === 'configure-roster') {
      const target = classes.find(item => item.id === action.classId);
      if (target) {
        if (onConfigureClass) onConfigureClass(target);
        else onOpenClass(target);
      }
    }
  };
  return (
    <>
    <AssistantPopover
      key={messaging?.owner ?? 'local'}
      locale={locale}
      workspace={{ classes, config, calendar, today, scheduleStatusByClassId, readLessons: observation.snapshot.read,
        forecasts: brain.diagnosis.paceForecasts, tasks: brain.tasks, navigate: runAction }}
      message={message}
      tips={brain.showTips ? { day: today, initiallyOpen: false } : undefined}
      helpReference={brain.helpReference}
      onOpenGuide={openGuide}
      contactLabel={brain.canContactTeam ? copy.contact : undefined}
      primaryAction={isContentOffer ? whatsapp : undefined}
      secondaryActionLabel={
        isContentOffer ? labels.ready.action
          : decision.kind === 'guidance' && brain.guidance.step === 'standby'
          ? (locale === 'ar' ? 'استعادة التنبيهات' : locale === 'en' ? 'Restore reminders' : 'Réactiver les rappels')
          : undefined
      }
      onSecondaryAction={
        isContentOffer && brain.target ? () => onOpenClass(brain.target!)
          : decision.kind === 'guidance' && brain.guidance.step === 'standby'
          ? () => { memory.reset(); setSelectedTaskId(undefined); }
          : undefined
      }
      dismissLabel={brain.canSkip ? labels.skip : undefined}
      onDismiss={brain.canSkip ? handleSkipCurrentMessage : undefined}
      keepOpenOnDismiss={hasMoreTasksAfterSkip}
      onContact={openContact}
      mood={behavior.mood}
      robotAction={behavior.robotAction}
      problemCount={behavior.problemCount}
      antennaFlash={behavior.antennaFlash}
      headRoundness={behavior.headRoundness}
      autoSleepMs={behavior.autoSleepMs}
      attentionKey={brain.skipKey && memory.seenToday(brain.skipKey) ? undefined : brain.attentionKey}
      onOpen={brain.skipKey ? () => memory.view(brain.skipKey!) : undefined}
      onClose={forgetSelection}
      findings={{ items: findings, onSelect: setSelectedTaskId }}
      actionBusy={
        recovering
        || (decision.kind === 'install-app' && pwaState.installing)
        || (decision.kind === 'enable-notifications' && notificationState.activating)
      }
      keepOpenOnAction={serviceError}
      onAction={brain.action.type === 'none' || brain.action.type === 'request-content'
        || (brain.action.type === 'schedule' && !onOpenSchedule) ? undefined
        : () => runAction(brain.action, message.detail)}
    />
    <PwaInstallModal
      open={pwaState.guideOpen}
      locale={locale}
      platform={pwaState.platform}
      onClose={() => setPwaGuideOpen(false)}
      onConfirmInstalled={markPwaInstalled}
    />
    {guide && <guide.Component isOpen onClose={closeGuide} initialReference={guide.reference} />}
    {contactStarted && contact.owner === messaging?.owner && <Suspense fallback={<p role="status">{copy.loading}</p>}>
      <TeacherConversation key={`${messaging?.owner ?? 'guest'}:${contact.target?.id ?? ''}:${contact.initialReplyTo ?? ''}`} open={contactOpen} onClose={() => setContactOpen(false)} locale={locale} {...contact} />
    </Suspense>}
    </>
  );
}
