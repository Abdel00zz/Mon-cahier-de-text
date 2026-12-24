import type { AppLocale } from '../types';
import { readWorkspaceScope, captureWorkspaceLease } from '../infrastructure/storage/accountWorkspace';
import { requestSyncJson } from '../infrastructure/sync/syncTransport';
import { clearInboxBadge } from '../infrastructure/push/appBadge';
import { pendingNativePushCleanup, rememberNativePushCleanup, forgetNativePushCleanup } from '../infrastructure/push/nativePushCleanup';

/*
 * Web Push de la PWA : les messages de la direction arrivent même application
 * fermée (Android, ordinateur, iPhone/iPad installés sur l'écran d'accueil).
 *
 *  1. le serveur fournit sa clé publique VAPID (`webConfig`) ;
 *  2. le navigateur crée l'abonnement (PushManager, notifications visibles) ;
 *  3. le serveur l'inscrit dans le registre d'appareils et rend une liaison ;
 *  4. le service worker garde cette liaison et n'affiche que les push qui la portent.
 *
 * Aucune demande d'autorisation ici : elle reste déclenchée par un geste
 * explicite (voir activateNativeNotifications).
 */

export type WebRemoteState = { available: boolean; registered: boolean | null; configured?: boolean;
  /** Un planificateur envoie les rappels de séance, application fermée comprise. */
  reminders?: boolean };

const enabledKey = (owner: string) => `cdt_web_push_v1_${owner}`;
const bindingKey = (owner: string) => `cdt_web_push_binding_v1_${owner}`;
const INSTALLATION_KEY = 'cdt_installation_id_v1';

let connecting: Promise<WebRemoteState> | null = null;
let connectionKey = '';
let publicKey: Promise<string | null> | null = null;

const request = <T>(owner: string, body: object) => requestSyncJson<T>('/api/notify', {
  method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-Workspace-Owner': owner },
  body: JSON.stringify(body),
}, 8_000);

const webPushSupported = (): boolean =>
  typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

function setWebPushEnabled(owner: string, enabled: boolean): void {
  try {
    if (enabled) localStorage.setItem(enabledKey(owner), 'true');
    else localStorage.removeItem(enabledKey(owner));
  } catch { /* Stockage plein : l'abonnement reste piloté par la permission. */ }
}

const isEnabled = (owner: string): boolean => {
  try { return localStorage.getItem(enabledKey(owner)) === 'true'; } catch { return false; }
};

/** Identifiant stable de l'appareil : remplace l'ancien abonnement de cet appareil, jamais celui d'un autre. */
const installationId = (): string => {
  try {
    const existing = localStorage.getItem(INSTALLATION_KEY);
    if (existing && /^[a-zA-Z0-9-]{16,100}$/.test(existing)) return existing;
    const created = crypto.randomUUID();
    localStorage.setItem(INSTALLATION_KEY, created);
    return created;
  } catch { return crypto.randomUUID(); }
};

const readBinding = (owner: string): { endpoint: string; binding: string } | null => {
  try {
    const raw = JSON.parse(localStorage.getItem(bindingKey(owner)) ?? 'null');
    return raw && typeof raw.endpoint === 'string' && typeof raw.binding === 'string' ? raw : null;
  } catch { return null; }
};

const writeBinding = (owner: string, value: { endpoint: string; binding: string } | null): void => {
  try {
    if (value) localStorage.setItem(bindingKey(owner), JSON.stringify(value));
    else localStorage.removeItem(bindingKey(owner));
  } catch { /* La liaison serveur reste la référence. */ }
};

const base64UrlToBytes = (value: string): Uint8Array<ArrayBuffer> => {
  const padded = `${value}${'='.repeat((4 - (value.length % 4)) % 4)}`.replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(padded);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
};

const sameKey = (subscription: PushSubscription, key: Uint8Array): boolean => {
  const current = subscription.options?.applicationServerKey;
  if (!current) return true;
  const bytes = new Uint8Array(current);
  return bytes.length === key.length && bytes.every((byte, index) => byte === key[index]);
};

const readyRegistration = async (): Promise<ServiceWorkerRegistration | null> => {
  if (!('serviceWorker' in navigator)) return null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      navigator.serviceWorker.ready,
      new Promise<null>(resolve => { timer = setTimeout(() => resolve(null), 6_000); }),
    ]);
  } finally { clearTimeout(timer); }
};

const tellServiceWorker = async (binding: string): Promise<void> => {
  const registration = await navigator.serviceWorker?.getRegistration();
  registration?.active?.postMessage({ type: 'PUSH_BINDING', binding });
};

const serverKey = (owner: string): Promise<string | null> => publicKey ??= request<{ configured: boolean; publicKey: string | null }>(owner, { action: 'webConfig' })
  .then(result => (result.configured && result.publicKey ? result.publicKey : null))
  .catch(() => { publicKey = null; return null; });

/** Inscription (ou réinscription silencieuse) de cet appareil, si l'enseignant l'a activée. */
export async function connectWebPush(locale: AppLocale, options: { force?: boolean } = {}): Promise<WebRemoteState> {
  const owner = readWorkspaceScope()?.owner;
  if (!owner || !webPushSupported()) return { available: false, registered: false };
  if (options.force) setWebPushEnabled(owner, true);
  const key = `${readWorkspaceScope()?.revision}:${locale}`;
  if (connecting && connectionKey === key) return connecting;
  const current = captureWorkspaceLease();
  connectionKey = key;
  const operation = (async (): Promise<WebRemoteState> => {
    try {
      await retryCleanup(owner, current);
      if (!current() || !isEnabled(owner) || Notification.permission !== 'granted') return { available: true, registered: false };
      const vapid = await serverKey(owner);
      if (!vapid) return { available: true, registered: false, configured: false };
      const registration = await readyRegistration();
      if (!registration || !current()) return { available: true, registered: null };
      const applicationServerKey = base64UrlToBytes(vapid);
      let subscription = await registration.pushManager.getSubscription();
      // Clé serveur changée : l'ancien abonnement ne peut plus recevoir.
      if (subscription && !sameKey(subscription, applicationServerKey)) {
        await subscription.unsubscribe().catch(() => false);
        subscription = null;
      }
      subscription ??= await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey });
      const json = subscription.toJSON();
      if (!current() || !json.endpoint || !json.keys) return { available: true, registered: false };
      const result = await request<{ configured: boolean; registered: boolean; binding?: string }>(owner,
        { action: 'webSubscribe', token: json.endpoint, keys: json.keys, locale, installationId: installationId(), utcOffset: -new Date().getTimezoneOffset() });
      if (!current()) return { available: true, registered: false };
      if (result.registered && result.binding) {
        writeBinding(owner, { endpoint: json.endpoint, binding: result.binding });
        await tellServiceWorker(result.binding);
      }
      return { available: true, registered: result.registered, configured: result.configured };
    } catch { return { available: true, registered: null }; }
  })().finally(() => { if (connecting === operation) connecting = null; });
  connecting = operation;
  return operation;
}

async function retryCleanup(owner: string, current: () => boolean, extra?: { token: string; binding: string }): Promise<boolean> {
  const devices = new Map(pendingNativePushCleanup(owner).map(device => [`${device.token}:${device.binding}`, device]));
  if (extra) devices.set(`${extra.token}:${extra.binding}`, { ...extra, at: Date.now() });
  const results = await Promise.all([...devices.values()].map(async device => {
    if (!current()) return false;
    try {
      await request(owner, { action: 'webUnsubscribe', token: device.token, binding: device.binding });
      forgetNativePushCleanup(owner, device.token, device.binding);
      return true;
    } catch { return false; }
  }));
  return results.every(Boolean);
}

/** État distant réel, sans rien demander ni créer. */
export async function webRemoteState(): Promise<WebRemoteState> {
  const owner = readWorkspaceScope()?.owner;
  if (!owner || !webPushSupported()) return { available: false, registered: false };
  const stored = readBinding(owner);
  if (!stored || !isEnabled(owner)) return { available: true, registered: false };
  try {
    const registration = await navigator.serviceWorker.getRegistration();
    const subscription = await registration?.pushManager.getSubscription();
    if (!subscription || subscription.endpoint !== stored.endpoint) return { available: true, registered: false };
    const result = await request<{ configured: boolean; registered: boolean; reminders?: boolean }>(owner,
      { action: 'webStatus', token: stored.endpoint, binding: stored.binding });
    return { available: true, ...result };
  } catch { return { available: true, registered: null }; }
}

/** Désinscription des deux côtés ; une coupure réseau laisse une entrée rejouée plus tard. */
export async function disconnectWebPush(): Promise<boolean> {
  const owner = readWorkspaceScope()?.owner;
  const current = captureWorkspaceLease();
  const stored = owner ? readBinding(owner) : null;
  try {
    const registration = await navigator.serviceWorker?.getRegistration();
    const subscription = await registration?.pushManager?.getSubscription();
    await subscription?.unsubscribe().catch(() => false);
    registration?.active?.postMessage({ type: 'PUSH_BINDING', binding: '' });
  } catch { /* Le serveur retire l'appareil ci-dessous. */ }
  finally { if (current()) await clearInboxBadge(); }
  if (!owner || !current()) return false;
  setWebPushEnabled(owner, false);
  writeBinding(owner, null);
  if (stored) rememberNativePushCleanup(owner, stored.endpoint, stored.binding);
  return retryCleanup(owner, current, stored ? { token: stored.endpoint, binding: stored.binding } : undefined);
}

/** Test de bout en bout : le serveur envoie un vrai push à cet appareil. */
export async function testWebPush(): Promise<{ ok: boolean; sent: number } | null> {
  const owner = readWorkspaceScope()?.owner;
  const stored = owner ? readBinding(owner) : null;
  if (!owner || !stored) return null;
  try { return await request(owner, { action: 'webTest', token: stored.endpoint, binding: stored.binding }); }
  catch { return null; }
}
