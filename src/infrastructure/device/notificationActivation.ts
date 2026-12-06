import { activateWebPush, getWebPushState, webPushSupported } from './webPush';

export interface NotificationActivationSnapshot {
  supported: boolean;
  checking: boolean;
  activating: boolean;
  permission: NotificationPermission | 'unsupported';
  subscribed: boolean;
}

const listeners = new Set<() => void>();
let initialized = false;

let snapshot: NotificationActivationSnapshot = {
  supported: webPushSupported() || (typeof window !== 'undefined' && typeof Notification !== 'undefined'),
  checking: true,
  activating: false,
  permission: typeof Notification !== 'undefined' ? Notification.permission : 'unsupported',
  subscribed: false,
};

function emit(): void {
  listeners.forEach(listener => {
    try {
      listener();
    } catch {
      // Ignore subscriber errors.
    }
  });
}

function setSnapshot(patch: Partial<NotificationActivationSnapshot>): void {
  const next: NotificationActivationSnapshot = { ...snapshot, ...patch };
  if (
    next.supported === snapshot.supported &&
    next.checking === snapshot.checking &&
    next.activating === snapshot.activating &&
    next.permission === snapshot.permission &&
    next.subscribed === snapshot.subscribed
  ) {
    return;
  }
  snapshot = next;
  emit();
}

async function refreshActivationState(): Promise<void> {
  const supported = typeof window !== 'undefined' && typeof Notification !== 'undefined';
  if (!supported) {
    setSnapshot({
      supported: false,
      checking: false,
      permission: 'unsupported',
      subscribed: false,
    });
    return;
  }

  try {
    const state = await getWebPushState();
    setSnapshot({
      supported: true,
      checking: false,
      permission: state.permission,
      subscribed: state.subscribed || state.permission === 'granted',
    });
  } catch {
    setSnapshot({
      supported: true,
      checking: false,
      permission: typeof Notification !== 'undefined' ? Notification.permission : 'unsupported',
      subscribed: typeof Notification !== 'undefined' && Notification.permission === 'granted',
    });
  }
}

function ensureInitialized(): void {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;
  void refreshActivationState();

  const onFocus = () => {
    if (document.visibilityState === 'visible') {
      void refreshActivationState();
    }
  };
  document.addEventListener('visibilitychange', onFocus);
  window.addEventListener('focus', onFocus);
  window.addEventListener('online', onFocus);
}

export function getNotificationActivationSnapshot(): NotificationActivationSnapshot {
  ensureInitialized();
  return snapshot;
}

export function subscribeNotificationActivation(listener: () => void): () => void {
  ensureInitialized();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export async function openCompanionNotificationSettings(onOpenSettings?: () => void): Promise<void> {
  onOpenSettings?.();
  await refreshActivationState();
}

export async function triggerCompanionNotificationActivation(options: {
  onEnableConfig?: () => void;
  onOpenSettings?: () => void;
}): Promise<void> {
  if (snapshot.activating) return;
  setSnapshot({ activating: true });
  try {
    if (typeof Notification === 'undefined') {
      options.onOpenSettings?.();
      return;
    }

    const locale = typeof document !== 'undefined' ? document.documentElement.lang || 'fr' : 'fr';
    if (webPushSupported()) {
      const state = await activateWebPush(locale);
      setSnapshot({
        permission: state.permission,
        subscribed: state.subscribed || state.permission === 'granted',
        checking: false,
      });
      if (state.permission === 'granted') {
        options.onEnableConfig?.();
      } else if (state.permission === 'denied') {
        options.onOpenSettings?.();
      }
      return;
    }

    const permission =
      Notification.permission === 'default'
        ? await Notification.requestPermission()
        : Notification.permission;
    setSnapshot({
      permission,
      subscribed: permission === 'granted',
      checking: false,
    });
    if (permission === 'granted') {
      options.onEnableConfig?.();
    } else if (permission === 'denied') {
      options.onOpenSettings?.();
    }
  } finally {
    setSnapshot({ activating: false });
  }
}
