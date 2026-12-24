import { createHash, timingSafeEqual } from 'node:crypto';
import { ApiRequest, ApiResponse, HttpError, sendError } from './_lib/http.js';
import { getRedis } from './_lib/redis.js';
import { runSessionReminders } from './_lib/sessionReminders.js';
import { webPushConfigured } from './_lib/webPush.js';

/*
 * Appelé chaque minute par un planificateur (cron-job.org, Vercel Cron, QStash…)
 * avec `Authorization: Bearer <CRON_SECRET>`. Sans ce secret, la route est fermée.
 */
const digest = (value: string) => createHash('sha256').update(value).digest();

export default async function handler(req: ApiRequest, res: ApiResponse) {
    res.setHeader('Cache-Control', 'no-store');
    try {
        if (req.method !== 'GET' && req.method !== 'POST') throw new HttpError(405, 'Méthode non autorisée.');
        const secret = process.env.CRON_SECRET?.trim() ?? '';
        if (secret.length < 16) throw new HttpError(503, 'Rappels application fermée non configurés (CRON_SECRET, 16 caractères au moins).');
        const header = req.headers.authorization;
        if (typeof header !== 'string' || !timingSafeEqual(digest(header), digest(`Bearer ${secret}`))) throw new HttpError(401, 'Accès refusé.');
        if (!webPushConfigured()) throw new HttpError(503, 'Web Push non configuré (clés VAPID).');
        return res.status(200).json({ ok: true, ...await runSessionReminders(await getRedis()) });
    } catch (error) {
        sendError(res, error);
    }
}
