import type { SessionScheduleStatus } from '@/domain/calendar/sessionScheduleStatus';
import { useTeacherMessaging } from '@/contexts/TeacherMessagingContext';
import { conversationCopy } from '@/features/messages/conversationCopy';
import { lazy, Suspense, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { AppConfig, AppLocale, ClassEvaluationEntry, ClassInfo, LessonsData } from '@/types';
import type { GuidanceConfig } from '@/domain/assistant/classGuidance';
import { resolveNotificationPrompt } from '@/domain/assistant/companionDecision';
import { defaultNotificationSettings } from '@/hooks/useConfigManager';
import { AssistantPopover } from './AssistantPopover';
import { PwaInstallModal } from './PwaInstallModal';
import { useCompanionRevision } from './useCompanionRevision';
import { useSyncProgress } from '@/hooks/useSyncProgress';
import { useSync } from '@/contexts/SyncContext';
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
import { companionLabels } from './companionCopy';
import { companionMessage } from './companionPresentation';

/** Délai après lequel une synchronisation au repos est considérée comme stable. */
const SYNC_SETTLE_MS = 8000;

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
        delivery: notificationState.delivery,
        subscribed: notificationState.subscribed,
        notificationSettings: config.notificationSettings,
      }),
    [notificationState, pwaState.shouldAskInstall, config.notificationSettings],
  );
  const [contactOpen, setContactOpen] = useState(false);
  const [contactStarted, setContactStarted] = useState(false);
  const [contactedClasses, setContactedClasses] = useState<ReadonlySet<string>>(() => new Set());
  const [ignoredClasses, setIgnoredClasses] = useState<ReadonlySet<string>>(() => new Set());
  const [skippedTasks, setSkippedTasks] = useState<ReadonlySet<string>>(() => new Set());
  const [skippedMessageKeys, setSkippedMessageKeys] = useState<ReadonlySet<string>>(() => new Set());
  const [selectedTaskId, setSelectedTaskId] = useState<string>();
  const today = useMoroccoToday();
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
    setIgnoredClasses(new Set());
    setSkippedTasks(new Set());
    setSkippedMessageKeys(new Set());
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
  // Repos durable de la synchronisation : au-delà de quelques secondes sans
  // transfert, « idle » n'est plus une attente mais un état stable.
  const [syncSettled, setSyncSettled] = useState(false);
  useEffect(() => {
    setSyncSettled(false);
    if (syncStatus !== 'idle' || progress.state === 'pulling' || progress.state === 'notebooks') return;
    const timer = window.setTimeout(() => setSyncSettled(true), SYNC_SETTLE_MS);
    return () => window.clearTimeout(timer);
  }, [syncStatus, progress.state, messaging?.owner]);
  const loading = Boolean(messaging?.enabled) && (progress.state === 'pulling' || progress.state === 'notebooks');
  const observation = useMemo(() => observeCompanionNotebooks({
    classes, config, calendar, today, now: Date.now(), preferredClassId, activeSessionClassIds, readLessons, loading,
  }), [classes, config, calendar, today, preferredClassId, activeSessionClassIds, readLessons, loading, revision, messaging?.owner]);
  const evaluate = useMemo(() => createCompanionEvaluation({
    classes, config, calendar, today, now: Date.now(), preferredClassId, visibleClassIds, activeSessionClassIds, scheduleStatusByClassId,
    readLessons, readActivity: readNotebookActivity, offersEnabled: hasSupportWhatsApp(),
    messageHistory: messaging?.history, contactedClassIds: contactedClasses, ignoredClassIds: ignoredClasses,
    pwaInstallRequired: pwaState.shouldAskInstall, notificationPrompt,
    skippedTaskIds: skippedTasks,
    skippedMessageKeys,
    services: { authenticated: Boolean(messaging?.enabled), online, syncStatus, transfer: progress.state,
      inboxLoaded: messaging?.loaded ?? false, inboxFailed: messaging?.failed ?? false, messages: messaging?.messages ?? [], syncSettled },
  }, observation), [observation, classes, config, calendar, today, preferredClassId, visibleClassIds, activeSessionClassIds, scheduleStatusByClassId,
    readLessons, messaging?.owner, messaging?.enabled, messaging?.history, messaging?.loaded, messaging?.failed,
    messaging?.messages, contactedClasses, ignoredClasses, pwaState.shouldAskInstall, notificationPrompt, skippedTasks, skippedMessageKeys,
    online, syncStatus, progress.state, syncSettled]);
  const brain = useMemo(() => evaluate(selectedTaskId), [evaluate, selectedTaskId]);
  const { decision, behavior, contentSuggestion } = brain;
  const reply = decision.kind === 'reply' ? decision.reply : undefined;
  const service = decision.kind !== 'guidance' && decision.kind !== 'offer' && decision.kind !== 'reply' && decision.kind !== 'calendar' && decision.kind !== 'install-app' && decision.kind !== 'enable-notifications' ? decision.kind : undefined;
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
    if (!brain.canSkip) return;
    if (decision.kind === 'offer' && contentSuggestion) {
      setIgnoredClasses(current => new Set([...current, contentSuggestion.target.id]));
    } else if (brain.selectedTask) {
      const nextId = brain.nextTaskId;
      setSkippedTasks(current => new Set([...current, brain.selectedTask!.id]));
      setSelectedTaskId(nextId);
    } else if (brain.skipKey) {
      setSkippedMessageKeys(current => new Set([...current, brain.skipKey!]));
    }
  };
  const isContentOffer = decision.kind === 'offer' && Boolean(contentSuggestion);
  const proposal = contentSuggestion ?? brain.emptyContentSuggestion;
  const whatsapp = proposal ? <WhatsAppContact key={proposal.target.id} locale={locale} target={proposal.target}
    intent={proposal.evidence.empty ? 'create' : proposal.origin === 'predefined' ? 'adapt' : 'enrich'}
    label={locale === 'ar' ? 'طلب محتوى عبر واتساب' : locale === 'en' ? 'Request material on WhatsApp' : 'Demander un cours sur WhatsApp'}
    onOpened={() => setContactedClasses(current => new Set([...current, proposal.target.id]))} /> : undefined;
  const hasMoreTasksAfterSkip = decision.kind === 'guidance' && Boolean(brain.selectedTask) && brain.tasks.length > 1;
  const runAction = (action: CompanionAction) => {
    if (action.type === 'install-app') { void triggerPwaInstall(); }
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
      workspace={{ classes, tasks: brain.tasks, navigate: runAction }}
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
          ? () => {
              setSkippedTasks(new Set());
              setSkippedMessageKeys(new Set());
              setIgnoredClasses(new Set());
              setSelectedTaskId(undefined);
            }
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
      attentionKey={brain.attentionKey}
      actionBusy={
        recovering
        || (decision.kind === 'install-app' && pwaState.installing)
        || (decision.kind === 'enable-notifications' && notificationState.activating)
      }
      keepOpenOnAction={serviceError}
      onAction={brain.action.type === 'none' || brain.action.type === 'request-content'
        || (brain.action.type === 'schedule' && !onOpenSchedule) ? undefined : () => runAction(brain.action)}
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
