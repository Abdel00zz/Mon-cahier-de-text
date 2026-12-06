import { ApiRequest, ApiResponse, HttpError, parseBody, sendError } from './_lib/http.js';
import { requireUser } from './_lib/auth.js';
import { assertWorkspaceOwner } from './_lib/workspaceOwner.js';
import { subscribeNativeDevice, unsubscribeNativeDevice, nativeDeviceStatus, sendNativeToOwner, validateNativeToken } from './_lib/nativePush.js';
import { webPushConfigured, webPushPublicKey } from './_lib/webPush.js';

/*
 * Push serveur : actions canoniques (`config`, `subscribe`, `unsubscribe`, `status`, `test`).
 * Les anciens alias `web*` et `native*` restent acceptés pour la rétrocompatibilité
 * des clients déjà installés. Les rappels de séance restent locaux.
 */
interface NotifyBody {
    action?: string;
    token?: unknown;
    binding?: unknown;
    locale?: unknown;
    installationId?: unknown;
    /** Web Push : clés `p256dh` et `auth` de l'abonnement du navigateur. */
    keys?: unknown;
}

export type CanonicalNotifyAction = 'config' | 'subscribe' | 'unsubscribe' | 'status' | 'test';

export function resolveNotifyAction(action: unknown): CanonicalNotifyAction | null {
    switch (action) {
        case 'config':
        case 'webConfig':
            return 'config';
        case 'subscribe':
        case 'webSubscribe':
        case 'nativeSubscribe':
            return 'subscribe';
        case 'unsubscribe':
        case 'webUnsubscribe':
        case 'nativeUnsubscribe':
            return 'unsubscribe';
        case 'status':
        case 'webStatus':
        case 'nativeStatus':
            return 'status';
        case 'test':
        case 'webTest':
        case 'nativeTest':
            return 'test';
        default:
            return null;
    }
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
    res.setHeader('Cache-Control', 'no-store');
    try {
        if (req.method !== 'POST') throw new HttpError(405, 'Méthode non autorisée.');
        const { phone } = await requireUser(req);
        if (req.headers['x-workspace-owner'] !== undefined) assertWorkspaceOwner(req.headers['x-workspace-owner'], phone);
        const body = parseBody<NotifyBody>(req.body);
        const action = resolveNotifyAction(body.action);
        // Clé publique VAPID : nécessaire au navigateur pour s'abonner (aucun secret).
        if (action === 'config') return res.status(200).json({ ok: true, configured: webPushConfigured(), publicKey: webPushPublicKey() });
        if (action === 'subscribe') {
            const isWeb = body.action === 'webSubscribe' || (body.action === 'subscribe' && body.keys !== undefined);
            return res.status(200).json(
                isWeb
                    ? await subscribeNativeDevice(phone, body.token, body.locale, body.installationId, body.keys ?? null)
                    : await subscribeNativeDevice(phone, body.token, body.locale, body.installationId),
            );
        }
        if (action === 'unsubscribe') return res.status(200).json(await unsubscribeNativeDevice(phone, body.token, body.binding));
        if (action === 'status') return res.status(200).json(await nativeDeviceStatus(phone, body.token, body.binding));
        if (action === 'test') {
            const status = await nativeDeviceStatus(phone, body.token, body.binding);
            const sent = status.registered ? await sendNativeToOwner(phone, { kind: 'test', timestamp: Date.now() }, validateNativeToken(body.token)) : 0;
            return res.status(200).json({ ok: sent > 0, sent });
        }
        throw new HttpError(400, 'Action inconnue.');
    } catch (error) {
        sendError(res, error);
    }
}
