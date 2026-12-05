import { dequal } from 'dequal';
import { createStore } from 'zustand/vanilla';
import {
  NOTIFICATION_STATE_EVENT,
  activateNativeNotifications,
  getPushNotificationState,
  isIOSDevice,
  isStandalone,
  notificationsActive,
  pushSupported,
} from '@/infrastructure/push/push';
import { subscribePwaInstall } from './pwaInstall';

export interface NotificationActivationSnapshot {
  readonly supported: boolean;
  readonly checking: boolean;
  readonly activating: boolean;
  readonly permission: NotificationPermission | 'unsupported';
  /** Rappels actifs sur cet appareil (permission accordée). */
  readonly subscribed: boolean;
}

let checking = false;
let initialized = false;
const activationStore = createStore<{ snapshot: NotificationActivationSnapshot | null }>(() => ({ snapshot: null }));

function isSupportedOnCurrentDevice(): boolean {
  if (!pushSupported()) return false;
  if (isIOSDevice() && !isStandalone()) return false;
  return true;
}

function computeInitialSnapshot(): NotificationActivationSnapshot {
  const supported = isSupportedOnCurrentDevice();
  const permission: NotificationPermission | 'unsupported' =
    supported && typeof Notification !== 'undefined' ? Notification.permission : 'unsupported';
  return { supported, checking: false, activating: false, permission, subscribed: permission === 'granted' };
}

function updateSnapshot(patch: Partial<NotificationActivationSnapshot>): void {
  const cachedSnapshot = activationStore.getState().snapshot;
  const base = cachedSnapshot ?? computeInitialSnapshot();
  const next: NotificationActivationSnapshot = {
    supported: patch.supported ?? base.supported,
    checking: patch.checking ?? base.checking,
    activating: patch.activating ?? base.activating,
    permission: patch.permission ?? base.permission,
    subscribed: patch.subscribed ?? base.subscribed,
  };
  if (cachedSnapshot && dequal(cachedSnapshot, next)) {
    return;
  }
  activationStore.setState({ snapshot: next });
}

async function refreshNotificationActivationState(): Promise<NotificationActivationSnapshot> {
  const supported = isSupportedOnCurrentDevice();
  if (!supported) {
    updateSnapshot({
      supported: false,
      checking: false,
      permission: 'unsupported',
      subscribed: false,
    });
    return activationStore.getState().snapshot!;
  }

  try {
    const state = await getPushNotificationState();
    const effectiveSupported = state.permission !== 'unsupported' && state.reason !== 'iosInstallRequired';
    updateSnapshot({
      supported: effectiveSupported,
      checking: false,
      permission: state.permission,
      subscribed: notificationsActive(state),
    });
  } catch {
    updateSnapshot({ checking: false });
  }
  return activationStore.getState().snapshot ?? computeInitialSnapshot();
}

function ensureListenersAttached(): void {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;

  const onRefresh = () => {
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    void refreshNotificationActivationState();
  };

  window.addEventListener(NOTIFICATION_STATE_EVENT, onRefresh);
  window.addEventListener('focus', onRefresh);
  window.addEventListener('online', onRefresh);
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', onRefresh);
  }
  subscribePwaInstall(() => {
    void refreshNotificationActivationState();
  });

  if (!checking) {
    checking = true;
    void refreshNotificationActivationState().finally(() => {
      checking = false;
    });
  }
}

export function getNotificationActivationSnapshot(): NotificationActivationSnapshot {
  let cachedSnapshot = activationStore.getState().snapshot;
  if (!cachedSnapshot) {
    cachedSnapshot = computeInitialSnapshot();
    activationStore.setState({ snapshot: cachedSnapshot });
  }
  return cachedSnapshot;
}

export function subscribeNotificationActivation(listener: () => void): () => void {
  ensureListenersAttached();
  return activationStore.subscribe(listener);
}

/** Le web ne peut pas ouvrir les réglages du système : on guide vers l'écran de l'application. */
export async function openCompanionNotificationSettings(onOpenAppSettings?: () => void): Promise<void> {
  onOpenAppSettings?.();
}

export async function triggerCompanionNotificationActivation(options: {
  onEnableConfig?: () => void;
  onOpenSettings?: () => void;
}): Promise<'activated' | 'settings' | 'dismissed'> {
  if (getNotificationActivationSnapshot().activating) return 'dismissed';

  const current = getNotificationActivationSnapshot();
  if (current.permission === 'denied') {
    await openCompanionNotificationSettings(options.onOpenSettings);
    return 'settings';
  }

  updateSnapshot({ activating: true });
  try {
    const result = await activateNativeNotifications();
    const isActive = notificationsActive(result);

    updateSnapshot({
      activating: false,
      checking: false,
      supported: result.permission !== 'unsupported' && result.reason !== 'iosInstallRequired',
      permission: result.permission,
      subscribed: isActive,
    });

    if (isActive) {
      options.onEnableConfig?.();
      return 'activated';
    }

    if (result.permission === 'denied' || result.reason === 'permissionDenied') {
      await openCompanionNotificationSettings(options.onOpenSettings);
      return 'settings';
    }

    return 'dismissed';
  } catch {
    updateSnapshot({ activating: false });
    options.onOpenSettings?.();
    return 'settings';
  }
}
