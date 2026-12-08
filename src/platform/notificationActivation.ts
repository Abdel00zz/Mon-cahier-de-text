export interface NotificationActivationSnapshot {
  supported: boolean;
  checking: boolean;
  activating: boolean;
  permission: NotificationPermission | 'unsupported';
  subscribed: boolean;
}

const listeners = new Set<() => void>();

let snapshot: NotificationActivationSnapshot = {
  supported: typeof window !== 'undefined' && 'Notification' in window,
  checking: false,
  activating: false,
  permission: typeof Notification !== 'undefined' ? Notification.permission : 'unsupported',
  subscribed: false,
};

function emit() {
  for (const listener of listeners) listener();
}

export function getNotificationActivationSnapshot(): NotificationActivationSnapshot {
  return snapshot;
}

export function subscribeNotificationActivation(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export async function openCompanionNotificationSettings(onOpenSettings?: () => void): Promise<void> {
  onOpenSettings?.();
}

export async function triggerCompanionNotificationActivation(options: {
  onEnableConfig?: () => void;
  onOpenSettings?: () => void;
} = {}): Promise<void> {
  if (typeof Notification === 'undefined') {
    options.onOpenSettings?.();
    return;
  }
  try {
    const result = await Notification.requestPermission();
    snapshot = {
      ...snapshot,
      permission: result,
      subscribed: result === 'granted',
    };
    emit();
    if (result === 'granted') {
      options.onEnableConfig?.();
    } else {
      options.onOpenSettings?.();
    }
  } catch {
    options.onOpenSettings?.();
  }
}
