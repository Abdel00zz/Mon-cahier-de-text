import { inboxPushText } from '../../src/domain/notifications/inboxPushText.js';
import type { NativeInboxPush, NativePushDevice } from './fcm.js';

/*
 * Web Push standard (RFC 8030 + VAPID) pour la PWA installée : Chrome, Edge,
 * Firefox, Samsung Internet et Safari iOS/iPadOS 16.4+ (écran d'accueil).
 * Aucune dépendance à un SDK de fournisseur : le navigateur choisit son
 * service de push, le serveur chiffre le message (aes128gcm) et le signe.
 *
 * Variables d'environnement : WEB_PUSH_PUBLIC_KEY, WEB_PUSH_PRIVATE_KEY
 * (paire VAPID, `npx web-push generate-vapid-keys`) et WEB_PUSH_SUBJECT
 * (`mailto:` ou URL https du responsable). Sans elles, le push distant est
 * simplement indisponible et les rappels locaux continuent.
 */

interface VapidConfig { publicKey: string; privateKey: string; subject: string }

const KEY = /^[A-Za-z0-9_-]{40,140}$/;
const vapid = (): VapidConfig | null => {
  const publicKey = process.env.WEB_PUSH_PUBLIC_KEY?.trim();
  const privateKey = process.env.WEB_PUSH_PRIVATE_KEY?.trim();
  const subject = process.env.WEB_PUSH_SUBJECT?.trim() || 'mailto:support@cahier.invalid';
  if (!publicKey || !privateKey || !KEY.test(publicKey) || !KEY.test(privateKey)) return null;
  if (!/^(?:mailto:|https:\/\/)/.test(subject)) return null;
  return { publicKey, privateKey, subject };
};

export const webPushConfigured = (): boolean => vapid() !== null;
export const webPushPublicKey = (): string | null => vapid()?.publicKey ?? null;

/** Point d'arrivée d'un service de push : URL https, sans identifiants ni fragment. */
export const validPushEndpoint = (raw: unknown): raw is string => {
  if (typeof raw !== 'string' || raw.length > 1000) return false;
  try {
    const url = new URL(raw);
    return url.protocol === 'https:' && !url.username && !url.password && !url.hash;
  } catch { return false; }
};

export const validPushKeys = (raw: unknown): raw is { p256dh: string; auth: string } =>
  !!raw && typeof raw === 'object'
  && typeof (raw as { p256dh?: unknown }).p256dh === 'string' && /^[A-Za-z0-9_-]{80,100}={0,2}$/.test((raw as { p256dh: string }).p256dh)
  && typeof (raw as { auth?: unknown }).auth === 'string' && /^[A-Za-z0-9_-]{16,32}={0,2}$/.test((raw as { auth: string }).auth);

let library: Promise<typeof import('web-push')> | null = null;

/**
 * Une notification VISIBLE par envoi : Safari et Chrome révoquent les
 * abonnements qui reçoivent des push silencieux. La mise à jour de pastille
 * (`badge-sync`) n'est donc jamais envoyée à un navigateur.
 */
export async function sendWebPush(device: NativePushDevice, payload: NativeInboxPush): Promise<{ sent: boolean; expired: boolean }> {
  const config = vapid();
  if (!config || !device.web || payload.kind === 'badge-sync') return { sent: false, expired: false };
  const text = inboxPushText(device.locale, payload.kind, payload.badgeCount ?? 1);
  try {
    const webpush = await (library ??= import('web-push').then(module => (module as unknown as { default?: typeof import('web-push') }).default ?? module));
    await webpush.sendNotification(
      { endpoint: device.token, keys: device.web },
      JSON.stringify({
        kind: payload.kind, binding: device.binding, locale: device.locale, title: text.title, body: text.body,
        badgeCount: payload.badgeCount ?? 0, timestamp: payload.timestamp,
      }),
      {
        vapidDetails: config,
        TTL: payload.kind === 'test' ? 300 : 86_400,
        urgency: 'high',
        // Un nouveau message remplace la notification en attente au lieu de s'empiler.
        topic: payload.kind === 'admin' ? 'cahier-inbox' : 'cahier-test',
        timeout: 10_000,
      },
    );
    return { sent: true, expired: false };
  } catch (error) {
    const status = (error as { statusCode?: unknown }).statusCode;
    // 404/410 : abonnement révoqué par le navigateur ou l'utilisateur.
    return { sent: false, expired: status === 404 || status === 410 };
  }
}
