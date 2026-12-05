import type { AdminMessage } from '../../types';
import type { ClassGuidance } from './classGuidance';
import type { CompanionCalendarNotice } from './companionCalendar';
import { pendingAdminMessages } from '../messages/conversation';

export type CompanionNotificationPrompt = 'activate' | 'settings';

export interface NotificationPromptEvaluationInput {
  supported: boolean;
  checking?: boolean;
  pwaInstallRequired?: boolean;
  permission: NotificationPermission | 'unsupported';
  subscribed?: boolean;
  notificationSettings?: {
    enabled?: boolean;
    pushEnabled?: boolean;
  };
}

/**
 * Règles cohérentes et ciblées pour proposer l'activation des notifications :
 * 1. Toujours APRÈS l'installation PWA (`pwaInstallRequired === false`).
 * 2. Uniquement si l'appareil/navigateur supporte les notifications et que l'état initial est résolu.
 * 3. Silencieux dès que la permission est accordée (`granted`), l'appareil souscrit et les rappels activés.
 * 4. Bascule en mode `'settings'` si la permission système a été bloquée (`denied`).
 */
export function resolveNotificationPrompt(
  input: NotificationPromptEvaluationInput,
): CompanionNotificationPrompt | undefined {
  if (input.pwaInstallRequired || input.checking || !input.supported || input.permission === 'unsupported') {
    return undefined;
  }
  const masterEnabled = input.notificationSettings?.enabled !== false;
  const pushEnabled = input.notificationSettings?.pushEnabled === true;
  const deviceSubscribed = input.subscribed !== false;

  if (input.permission === 'granted' && deviceSubscribed && masterEnabled && pushEnabled) {
    return undefined;
  }

  if (input.permission === 'denied') {
    return 'settings';
  }

  return 'activate';
}

export interface CompanionSignals {
  guidance: ClassGuidance;
  authenticated: boolean;
  online: boolean;
  syncStatus: 'idle' | 'pending' | 'syncing' | 'synced' | 'offline' | 'error';
  transfer: 'idle' | 'pulling' | 'ready' | 'notebooks' | 'failed';
  inboxLoaded: boolean;
  inboxFailed: boolean;
  messages: readonly AdminMessage[];
  hasNotebookReader: boolean;
  hasContentSuggestion?: boolean;
  calendarNotice?: CompanionCalendarNotice;
  pwaInstallRequired?: boolean;
  notificationPrompt?: CompanionNotificationPrompt;
  /**
   * La synchronisation est restée au repos assez longtemps pour que ce repos
   * soit un état stable (cahiers locaux non associés, aucun travail en file)
   * et non l'attente du premier échange. Sans lui, le robot restait bloqué
   * sur « vérification » et ne guidait plus jamais l'enseignant.
   */
  syncSettled?: boolean;
}

export type CompanionDecision =
  | { kind: 'install-app' }
  | { kind: 'enable-notifications'; mode: CompanionNotificationPrompt }
  | { kind: 'reply'; reply: AdminMessage }
  | { kind: 'calendar'; notice: CompanionCalendarNotice }
  | { kind: 'guidance' | 'offer' | 'sync-error' | 'offline' | 'checking' | 'inbox-error' };

const UNSETTLED_STEPS: ReadonlySet<string> = new Set(['create', 'checking', 'notebook-empty', 'notebook-unavailable']);

/** One deterministic arbitration point. Unknown or failed checks never become a success offer. */
export function decideCompanion(signals: CompanionSignals): CompanionDecision {
  const { guidance, authenticated, syncStatus, transfer } = signals;
  if (authenticated && signals.online && (syncStatus === 'error' || transfer === 'failed')) return { kind: 'sync-error' };
  if (authenticated && signals.online && signals.inboxFailed) return { kind: 'inbox-error' };
  // With no service failure to recover, a real lesson remains actionable offline.
  if (guidance.step === 'active-session') return { kind: 'guidance' };
  // A download in progress only matters while the data it brings decides the message:
  // an empty class list or notebooks still arriving are not yet a diagnosis.
  if (authenticated && (transfer === 'pulling' || transfer === 'notebooks') && UNSETTLED_STEPS.has(guidance.step)) return { kind: 'checking' };

  const reply = pendingAdminMessages(signals.messages)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id))[0];
  if (authenticated && reply) return { kind: 'reply', reply };
  const canSuggestContent = signals.hasNotebookReader && signals.hasContentSuggestion;
  if (guidance.step !== 'ready') return { kind: 'guidance' };
  if (authenticated) {
    if (!signals.online || syncStatus === 'offline') return { kind: 'offline' };
    // Background sync is silent: the header indicator shows it, the robot keeps teaching.
    if (syncStatus === 'pending' || syncStatus === 'syncing') return { kind: 'guidance' };
    if ((!signals.inboxLoaded && !signals.inboxFailed) || (syncStatus === 'idle' && !signals.syncSettled)) return { kind: 'checking' };
  }
  // One subject per message: a calendar notice replaces an optional offer, never prefixes it.
  if (guidance.step === 'ready' && signals.calendarNotice) return { kind: 'calendar', notice: signals.calendarNotice };
  // Device setup is optional. It must never obscure a real class, reply or recovery action.
  if (signals.online && signals.pwaInstallRequired) return { kind: 'install-app' };
  if (signals.online && signals.notificationPrompt) return { kind: 'enable-notifications', mode: signals.notificationPrompt };
  return { kind: canSuggestContent && signals.online ? 'offer' : 'guidance' };
}
