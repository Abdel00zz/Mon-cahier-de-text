import { apiFetch } from './apiFetch';

export interface WebPushState {
  supported: boolean;
  permission: NotificationPermission | 'unsupported';
  subscribed: boolean;
  serverRegistered: boolean | null;
  remoteAvailable: boolean;
  reason?: 'unsupported' | 'permissionDenied' | 'permissionDismissed' | 'serviceWorkerMissing' | 'remoteUnavailable' | 'offline';
}

const INSTALLATION_ID_KEY = 'cdt_push_installation_id_v1';
const BINDING_STORAGE_KEY = 'cdt_push_binding_v1';

interface StoredBinding {
  token: string;
  binding: string;
}

function getOrCreateInstallationId(): string {
  try {
    const existing = localStorage.getItem(INSTALLATION_ID_KEY);
    if (existing) return existing;
    const generated =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem(INSTALLATION_ID_KEY, generated);
    return generated;
  } catch {
    return 'web-ephemeral';
  }
}

export function readStoredPushBinding(): StoredBinding | null {
  try {
    const raw = localStorage.getItem(BINDING_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredBinding>;
    if (typeof parsed.token === 'string' && typeof parsed.binding === 'string') {
      return { token: parsed.token, binding: parsed.binding };
    }
  } catch {
    // Ignore malformed storage values.
  }
  return null;
}

export function writeStoredPushBinding(value: StoredBinding | null): void {
  try {
    if (!value) localStorage.removeItem(BINDING_STORAGE_KEY);
    else localStorage.setItem(BINDING_STORAGE_KEY, JSON.stringify(value));
  } catch {
    // Storage may be restricted.
  }
  try {
    navigator.serviceWorker?.controller?.postMessage({
      type: 'PUSH_BINDING',
      binding: value?.binding ?? '',
    });
  } catch {
    // SW messaging is best-effort.
  }
}

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function webPushSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof Notification !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window
  );
}

async function getSwRegistration(): Promise<ServiceWorkerRegistration | null> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return null;
  try {
    const existing = await navigator.serviceWorker.getRegistration();
    if (existing) return existing;
    return await Promise.race([
      navigator.serviceWorker.ready,
      new Promise<null>(resolve => window.setTimeout(() => resolve(null), 1500)),
    ]);
  } catch {
    return null;
  }
}

async function fetchWebPushConfig(): Promise<{ configured: boolean; publicKey?: string }> {
  const res = await apiFetch('/api/notify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'config' }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) return { configured: false };
  const data = (await res.json().catch(() => null)) as { configured?: boolean; publicKey?: string } | null;
  return {
    configured: Boolean(data?.configured && data?.publicKey),
    publicKey: typeof data?.publicKey === 'string' ? data.publicKey : undefined,
  };
}

export async function getWebPushState(): Promise<WebPushState> {
  if (!webPushSupported()) {
    return {
      supported: false,
      permission: typeof Notification !== 'undefined' ? Notification.permission : 'unsupported',
      subscribed: false,
      serverRegistered: null,
      remoteAvailable: false,
      reason: 'unsupported',
    };
  }

  const permission = Notification.permission;
  const reg = await getSwRegistration();
  const subscription = reg ? await reg.pushManager.getSubscription().catch(() => null) : null;
  const stored = readStoredPushBinding();

  let serverRegistered: boolean | null = null;
  let remoteAvailable = false;

  if (typeof navigator === 'undefined' || navigator.onLine !== false) {
    try {
      const cfg = await fetchWebPushConfig();
      remoteAvailable = cfg.configured;
      if (subscription && cfg.configured) {
        const res = await apiFetch('/api/notify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'status',
            token: subscription.endpoint,
            binding: stored?.binding ?? '',
          }),
          signal: AbortSignal.timeout(8_000),
        });
        if (res.ok) {
          const data = (await res.json().catch(() => null)) as { registered?: boolean } | null;
          serverRegistered = Boolean(data?.registered);
        }
      }
    } catch {
      serverRegistered = null;
    }
  }

  return {
    supported: true,
    permission,
    subscribed: Boolean(subscription),
    serverRegistered,
    remoteAvailable,
  };
}

export async function activateWebPush(locale = 'fr'): Promise<WebPushState> {
  if (!webPushSupported()) return getWebPushState();

  let permission = Notification.permission;
  if (permission === 'default') {
    permission = await Notification.requestPermission();
  }
  if (permission !== 'granted') {
    return {
      supported: true,
      permission,
      subscribed: false,
      serverRegistered: false,
      remoteAvailable: false,
      reason: permission === 'denied' ? 'permissionDenied' : 'permissionDismissed',
    };
  }

  const reg = await getSwRegistration();
  if (!reg) {
    return {
      supported: true,
      permission,
      subscribed: false,
      serverRegistered: false,
      remoteAvailable: false,
      reason: 'serviceWorkerMissing',
    };
  }

  try {
    const cfg = await fetchWebPushConfig();
    if (!cfg.configured || !cfg.publicKey) {
      return {
        supported: true,
        permission,
        subscribed: false,
        serverRegistered: false,
        remoteAvailable: false,
        reason: 'remoteUnavailable',
      };
    }

    let subscription = await reg.pushManager.getSubscription();
    if (!subscription) {
      subscription = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(cfg.publicKey),
      });
    }

    const keys = subscription.toJSON().keys ?? {};
    const res = await apiFetch('/api/notify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'subscribe',
        token: subscription.endpoint,
        locale,
        installationId: getOrCreateInstallationId(),
        keys,
      }),
      signal: AbortSignal.timeout(10_000),
    });

    if (res.ok) {
      const data = (await res.json().catch(() => null)) as { binding?: string } | null;
      if (typeof data?.binding === 'string') {
        writeStoredPushBinding({ token: subscription.endpoint, binding: data.binding });
      }
      return {
        supported: true,
        permission,
        subscribed: true,
        serverRegistered: true,
        remoteAvailable: true,
      };
    }
  } catch {
    // Local notifications remain active even if Web Push registration fails.
  }

  return getWebPushState();
}

export async function connectWebPush(locale = 'fr'): Promise<void> {
  if (!webPushSupported() || Notification.permission !== 'granted') return;
  const reg = await getSwRegistration();
  if (!reg) return;
  const existing = await reg.pushManager.getSubscription().catch(() => null);
  if (!existing) return;
  await activateWebPush(locale);
}

export async function unsubscribeWebPush(): Promise<void> {
  const stored = readStoredPushBinding();
  const reg = await getSwRegistration();
  const subscription = reg ? await reg.pushManager.getSubscription().catch(() => null) : null;
  const token = subscription?.endpoint ?? stored?.token;

  if (token) {
    await apiFetch('/api/notify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'unsubscribe',
        token,
        binding: stored?.binding ?? '',
      }),
      signal: AbortSignal.timeout(8_000),
    }).catch(() => {});
  }

  if (subscription) {
    await subscription.unsubscribe().catch(() => {});
  }
  writeStoredPushBinding(null);
}

export async function sendWebPushTest(): Promise<boolean> {
  const stored = readStoredPushBinding();
  const reg = await getSwRegistration();
  const subscription = reg ? await reg.pushManager.getSubscription().catch(() => null) : null;
  const token = subscription?.endpoint ?? stored?.token;
  if (!token) return false;

  const res = await apiFetch('/api/notify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      action: 'test',
      token,
      binding: stored?.binding ?? '',
    }),
    signal: AbortSignal.timeout(10_000),
  }).catch(() => null);
  if (!res?.ok) return false;
  const data = (await res.json().catch(() => null)) as { ok?: boolean } | null;
  return Boolean(data?.ok);
}
