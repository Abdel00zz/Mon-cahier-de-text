import { apiFetch } from '@/infrastructure/device/apiFetch';
import {
  activateWebPush,
  getWebPushState,
  readStoredPushBinding,
  unsubscribeWebPush,
  webPushSupported,
  writeStoredPushBinding,
  type WebPushState,
} from '@/infrastructure/device/webPush';
import { readNotificationVibration } from './notificationDevicePreferences';

export interface PushNotificationState {
  permission: NotificationPermission | 'unsupported';
  subscribed: boolean;
  serverRegistered: boolean | null;
  remoteAvailable: boolean;
  reason?: WebPushState['reason'] | 'nativeUnavailable';
}

const PENDING_CLEANUP_KEY = 'cdt_push_cleanup_pending_v1';

export function pushSupported(): boolean {
  return typeof window !== 'undefined' && typeof Notification !== 'undefined';
}

export function isIOSDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

export function isStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = navigator as Navigator & { standalone?: boolean };
  return (
    nav.standalone === true ||
    window.matchMedia?.('(display-mode: standalone)').matches === true
  );
}

export function notificationsActive(state: PushNotificationState): boolean {
  return state.permission === 'granted';
}

export function hasPendingPushCleanup(): boolean {
  if (typeof localStorage === 'undefined') return false;
  try {
    return localStorage.getItem(PENDING_CLEANUP_KEY) === '1';
  } catch {
    return false;
  }
}

function setPendingPushCleanup(pending: boolean): void {
  if (typeof localStorage === 'undefined') return;
  try {
    if (pending) localStorage.setItem(PENDING_CLEANUP_KEY, '1');
    else localStorage.removeItem(PENDING_CLEANUP_KEY);
  } catch {
    /* ignore storage limits */
  }
}

export async function getPushNotificationState(): Promise<PushNotificationState> {
  if (!pushSupported()) {
    return {
      permission: 'unsupported',
      subscribed: false,
      serverRegistered: null,
      remoteAvailable: false,
      reason: 'unsupported',
    };
  }
  const state = await getWebPushState();
  return {
    permission: state.permission,
    subscribed: state.subscribed,
    serverRegistered: state.serverRegistered,
    remoteAvailable: state.remoteAvailable,
    reason: state.reason,
  };
}

export async function activateNativeNotifications(locale?: string): Promise<PushNotificationState> {
  if (!pushSupported()) return getPushNotificationState();
  const resolvedLocale =
    locale ?? (typeof document !== 'undefined' ? document.documentElement.lang || 'fr' : 'fr');
  if (!webPushSupported()) {
    let permission = Notification.permission;
    if (permission === 'default') {
      permission = await Notification.requestPermission();
    }
    return {
      permission,
      subscribed: false,
      serverRegistered: null,
      remoteAvailable: false,
      reason: permission === 'denied' ? 'permissionDenied' : permission === 'default' ? 'permissionDismissed' : 'unsupported',
    };
  }
  const state = await activateWebPush(resolvedLocale);
  if (state.serverRegistered) setPendingPushCleanup(false);
  return {
    permission: state.permission,
    subscribed: state.subscribed,
    serverRegistered: state.serverRegistered,
    remoteAvailable: state.remoteAvailable,
    reason: state.reason,
  };
}

export async function unsubscribeFromPush(): Promise<{
  ok: boolean;
  localUnsubscribed: boolean;
  serverUnregistered: boolean;
}> {
  const stored = readStoredPushBinding();
  let token = stored?.token;
  let subscription: PushSubscription | null = null;
  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      subscription = reg ? await reg.pushManager.getSubscription().catch(() => null) : null;
      if (subscription?.endpoint) token = subscription.endpoint;
    } catch {
      /* ignore */
    }
  }

  let serverUnregistered = !token;
  if (token) {
    try {
      const res = await apiFetch('/api/notify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'unsubscribe',
          token,
          binding: stored?.binding ?? '',
        }),
        signal: AbortSignal.timeout(8_000),
      });
      serverUnregistered = res.ok;
    } catch {
      serverUnregistered = false;
    }
  }

  let localUnsubscribed = true;
  if (subscription) {
    localUnsubscribed = await subscription.unsubscribe().catch(() => false);
  }
  await unsubscribeWebPush().catch(() => {});
  if (localUnsubscribed) writeStoredPushBinding(null);
  setPendingPushCleanup(localUnsubscribed && !serverUnregistered);

  return {
    ok: localUnsubscribed && serverUnregistered,
    localUnsubscribed,
    serverUnregistered,
  };
}

export async function sendTestNotification(): Promise<{ ok: boolean; sent: number }> {
  const stored = readStoredPushBinding();
  let token = stored?.token;
  if (!token && typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = reg ? await reg.pushManager.getSubscription().catch(() => null) : null;
      token = sub?.endpoint;
    } catch {
      /* ignore */
    }
  }
  if (!token) return { ok: false, sent: 0 };
  try {
    const res = await apiFetch('/api/notify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'test',
        token,
        binding: stored?.binding ?? '',
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return { ok: false, sent: 0 };
    const data = (await res.json().catch(() => null)) as { ok?: boolean; sent?: number } | null;
    const sent = typeof data?.sent === 'number' ? data.sent : data?.ok ? 1 : 0;
    return { ok: Boolean(data?.ok), sent };
  } catch {
    return { ok: false, sent: 0 };
  }
}

export async function showLocalNotification(
  title: string,
  body: string,
  id: string,
  url: string,
  tag: string,
  vibrate: boolean,
  isFresh: () => boolean,
  _locale?: string,
): Promise<boolean> {
  if (!pushSupported() || Notification.permission !== 'granted' || !isFresh()) return false;
  const shouldVibrate = vibrate || readNotificationVibration();
  const options: NotificationOptions & { vibrate?: number[]; renotify?: boolean } = {
    body,
    tag: `${tag}:${id}`,
    icon: '/icons/icon-192.png',
    badge: '/icons/icon-192.png',
    data: { url },
    renotify: true,
    ...(shouldVibrate ? { vibrate: [180, 90, 180] } : {}),
  };

  try {
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg?.showNotification && isFresh()) {
        await reg.showNotification(title, options);
        return true;
      }
    }
    if (isFresh()) {
      const notification = new Notification(title, options);
      notification.onclick = () => {
        try {
          window.focus();
          if (url.startsWith('/#')) window.location.hash = url.slice(1);
        } catch {
          /* ignore */
        }
      };
      return true;
    }
  } catch {
    return false;
  }
  return false;
}
