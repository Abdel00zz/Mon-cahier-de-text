import { ApiRequest, ApiResponse, HttpError, parseBody, sendError } from './_lib/http.js';
import { requireUser } from './_lib/auth.js';
import { assertWorkspaceOwner } from './_lib/workspaceOwner.js';
import { subscribeNativeDevice, unsubscribeNativeDevice, nativeDeviceStatus, sendNativeToOwner, validateNativeToken } from './_lib/nativePush.js';
import { getRedis } from './_lib/redis.js';
import { remindersRunning } from './_lib/sessionReminders.js';
import { webPushConfigured, webPushPublicKey } from './_lib/webPush.js';

/*
 * Push serveur : Web Push standard pour la PWA (actions `web*`), FCM pour les
 * anciennes installations Android encore inscrites (actions `native*`).
 * Les deux partagent le même registre d'appareils (cinq par compte) et la
 * même liaison compte ↔ appareil. Les rappels de séance application fermée
 * partent de /api/reminders.
 */
interface NotifyBody {
    action?: string;
    token?: unknown;
    binding?: unknown;
    locale?: unknown;
    installationId?: unknown;
    /** Web Push : clés `p256dh` et `auth` de l'abonnement du navigateur. */
    keys?: unknown;
    /** Heure de l'appareil : minutes à l'est de UTC, pour les rappels de séance. */
    utcOffset?: unknown;
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
    res.setHeader('Cache-Control', 'no-store');
    try {
        if (req.method !== 'POST') throw new HttpError(405, 'Méthode non autorisée.');
        const { phone } = await requireUser(req);
        if (req.headers['x-workspace-owner'] !== undefined) assertWorkspaceOwner(req.headers['x-workspace-owner'], phone);
        const body = parseBody<NotifyBody>(req.body);
        // Clé publique VAPID : nécessaire au navigateur pour s'abonner (aucun secret).
        if (body.action === 'webConfig') return res.status(200).json({ ok: true, configured: webPushConfigured(), publicKey: webPushPublicKey() });
        if (body.action === 'webSubscribe') return res.status(200).json(await subscribeNativeDevice(phone, body.token, body.locale, body.installationId, body.keys ?? null, body.utcOffset));
        if (body.action === 'nativeSubscribe') return res.status(200).json(await subscribeNativeDevice(phone, body.token, body.locale, body.installationId));
        if (body.action === 'nativeUnsubscribe' || body.action === 'webUnsubscribe') return res.status(200).json(await unsubscribeNativeDevice(phone, body.token, body.binding));
        if (body.action === 'webStatus') {
            const [status, reminders] = await Promise.all([nativeDeviceStatus(phone, body.token, body.binding), getRedis().then(remindersRunning)]);
            return res.status(200).json({ ...status, reminders });
        }
        if (body.action === 'nativeStatus') return res.status(200).json(await nativeDeviceStatus(phone, body.token, body.binding));
        if (body.action === 'nativeTest' || body.action === 'webTest') {
            const status = await nativeDeviceStatus(phone, body.token, body.binding);
            const sent = status.registered ? await sendNativeToOwner(phone, { kind: 'test', timestamp: Date.now() }, validateNativeToken(body.token)) : 0;
            return res.status(200).json({ ok: sent > 0, sent });
        }
        throw new HttpError(400, 'Action inconnue.');
    } catch (error) {
        sendError(res, error);
    }
}
