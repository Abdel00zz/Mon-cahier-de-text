import { chunk, uniq } from 'es-toolkit';
import type { AppConfig, ClassInfo, LessonsData, TimetableEntry } from '../../src/types/index.js';
import { getBundledCalendar, todayInMorocco, type HolidayCalendar } from '../../src/domain/calendar/calendar.js';
import { DEFAULT_TIMETABLE_CLOCK, getDaySessionBlocks, resolveTimetableClock } from '../../src/domain/calendar/timetable.js';
import { detectSessionAlerts, moroccoClockMinutes, sessionAlertWindows } from '../../src/domain/notifications/sessionAlertEngine.js';
import { sessionNotificationCopy } from '../../src/domain/notifications/sessionNotificationCopy.js';
import { collectSessionDates } from '../../src/infrastructure/printing/printMeta.js';
import type { NativePushDevice, SessionPush } from './fcm.js';
import { sendNativeToOwner } from './nativePush.js';
import { KEYS, type RedisClient } from './redis.js';

/*
 * Rappels de séance application fermée. Un planificateur appelle /api/reminders
 * chaque minute ; un agenda compact, refait toutes les trente minutes, dit s'il
 * y a quelque chose à faire. Un passage ordinaire ne lit donc qu'un document.
 *
 * Mêmes règles et mêmes textes que la page (sessionAlertEngine,
 * sessionNotificationCopy), relus sur les données du moment juste avant l'envoi.
 */

/** Fenêtre [de, à[ en millisecondes d'un rappel possible. */
type Due = [id: string, from: number, to: number];
interface Agenda { builtAt: number; owners: Record<string, { zone: string; due: Due[] }>; done: Record<string, number> }
interface Workspace { classes?: ClassInfo[]; timetable?: TimetableEntry[]; settings?: Record<string, unknown> & { notify?: unknown } }

const AGENDA_LIFETIME = 30 * 60_000;
/** Au-delà, le planificateur est considéré comme arrêté. */
const PULSE_LIFETIME = 2 * 3600_000;
const LOCK_SECONDS = 90;
const PARALLEL_OWNERS = 10;

/** L'heure affichée par le téléphone fait foi, comme dans l'application : les
 *  tables de fuseaux d'un serveur peuvent ignorer un changement marocain récent. */
export const zoneForOffset = (offset: unknown, fallback: string): string => {
    if (typeof offset !== 'number' || !Number.isInteger(offset) || offset % 60 || Math.abs(offset) > 720) return fallback;
    const hours = offset / 60;
    return hours === 0 ? 'Etc/GMT' : `Etc/GMT${hours > 0 ? '-' : '+'}${Math.abs(hours)}`; // Signe inversé par convention POSIX.
};

const latestOffset = (devices: NativePushDevice[]): number | undefined => devices
    .filter(device => device.web && device.clock)
    .sort((a, b) => b.clock!.at - a.clock!.at)[0]?.clock!.offset;

const readWorkspace = async (redis: RedisClient, phone: string) => {
    const [blob, globalClock, clock] = await Promise.all([
        redis.get<Workspace>(KEYS.classes(phone)),
        redis.get(KEYS.adminTimetableClock),
        redis.get(KEYS.adminTimetableClockForUser(phone)),
    ]);
    if (!blob?.classes?.length) return null;
    const { notify, ...settings } = blob.settings ?? {};
    const config = {
        ...settings,
        timetable: blob.timetable ?? [],
        timetableClock: resolveTimetableClock(globalClock ?? DEFAULT_TIMETABLE_CLOCK, clock),
        ...(notify ? { notificationSettings: notify } : {}),
    } as Partial<AppConfig>;
    return { config, classes: blob.classes };
};

const planOwner = async (redis: RedisClient, phone: string, calendar: HolidayCalendar, now: Date): Promise<Agenda['owners'][string] | null> => {
    const devices = Object.values(await redis.hgetall<Record<string, NativePushDevice>>(KEYS.nativePushDevices(phone)) ?? {});
    if (!devices.some(device => device.web)) return null;
    const workspace = await readWorkspace(redis, phone);
    if (!workspace || workspace.config.notificationSettings?.enabled === false) return null;
    const { config } = workspace;
    const zone = zoneForOffset(latestOffset(devices), calendar.fuseau);
    const today = todayInMorocco(now, { ...calendar, fuseau: zone });
    const minute = moroccoClockMinutes(now, zone);
    const ends = uniq(getDaySessionBlocks(config.timetable ?? [], new Date(`${today}T12:00:00Z`).getUTCDay(), config.timetableClock).map(block => block.endMin));
    const due = ends.flatMap(end => sessionAlertWindows(config.notificationSettings, today, end)
        .map(({ id, from, to }): Due => [id, Math.round(now.getTime() + (from - minute) * 60_000), Math.round(now.getTime() + (to - minute) * 60_000)]))
        .filter(([, , to]) => to > now.getTime());
    return due.length ? { zone, due } : null;
};

/** Une donnée illisible chez un enseignant ne prive jamais les autres de leur rappel. */
const forEachOwner = async <T>(owners: string[], work: (phone: string) => Promise<T>): Promise<Array<{ phone: string; value: T }>> => {
    const results: Array<{ phone: string; value: T }> = [];
    for (const group of chunk(owners, PARALLEL_OWNERS)) {
        await Promise.all(group.map(async phone => {
            try { results.push({ phone, value: await work(phone) }); }
            catch (error) { console.warn('[reminders] compte ignoré', error instanceof Error ? error.name : 'erreur'); }
        }));
    }
    return results;
};

const buildAgenda = async (redis: RedisClient, calendar: HolidayCalendar, now: Date, previous: Agenda | null): Promise<Agenda> => {
    const phones = uniq(Object.values(await redis.hgetall<Record<string, string>>(KEYS.nativePushOwners) ?? {}));
    const planned = await forEachOwner(phones, phone => planOwner(redis, phone, calendar, now));
    return {
        builtAt: now.getTime(),
        owners: Object.fromEntries(planned.flatMap(({ phone, value }) => value ? [[phone, value]] : [])),
        done: Object.fromEntries(Object.entries(previous?.done ?? {}).filter(([, to]) => to > now.getTime())),
    };
};

const doneKey = (phone: string, id: string) => `${phone}|${id}`;
const dueNow = (agenda: Agenda, now: number): Record<string, Due[]> => Object.fromEntries(Object.entries(agenda.owners)
    .map(([phone, { due }]) => [phone, due.filter(([id, from, to]) => now >= from && now < to && !(doneKey(phone, id) in agenda.done))] as const)
    .filter(([, due]) => due.length));

/** Ce qu'il faut vraiment dire maintenant : préférences, absences, vacances et dates relues à l'instant. */
const composeOwner = async (redis: RedisClient, phone: string, ids: string[], calendar: HolidayCalendar, now: Date): Promise<SessionPush[]> => {
    const [user, workspace] = await Promise.all([redis.get<{ blocked?: boolean }>(KEYS.user(phone)), readWorkspace(redis, phone)]);
    if (!user || user.blocked || !workspace) return [];
    const { config, classes } = workspace;
    const wanted = (hasDate: (classId: string, date: string) => boolean) =>
        detectSessionAlerts(config, classes, calendar, now, hasDate).events.filter(event => ids.includes(event.id));
    const candidates = uniq(wanted(() => false).filter(event => event.kind === 'missing').flatMap(event => event.classIds));
    const dates = new Map(await Promise.all(candidates.map(async classId => {
        const blob = await redis.get<{ lessonsData: LessonsData }>(KEYS.lessons(phone, classId));
        return [classId, blob?.lessonsData ? collectSessionDates(blob.lessonsData) : null] as const;
    })));
    // Cahier jamais synchronisé : le serveur ne sait pas, il se tait.
    return wanted((classId, date) => dates.get(classId)?.includes(date) ?? true).map(event => {
        const { to } = sessionAlertWindows(config.notificationSettings, event.date, event.end).find(({ id }) => id === event.id)!;
        return {
            kind: event.kind === 'end' ? 'session-reminder' : 'missing-date',
            tag: event.id,
            url: event.classIds.length === 1 ? `/#/classe/${encodeURIComponent(event.classIds[0])}` : '/#/',
            ttl: Math.max(30, Math.round((to - moroccoClockMinutes(now, calendar.fuseau)) * 60)),
            timestamp: now.getTime(),
            text: locale => sessionNotificationCopy(event.kind, event.classIds, classes, locale, event.remainingMinutes),
        };
    });
};

export interface ReminderRun { due: number; sent: number; busy?: boolean }

/** Un passage du planificateur. Au plus une diffusion par séance, même si deux passages se chevauchent. */
export async function runSessionReminders(redis: RedisClient, now = new Date(),
    send: (phone: string, push: SessionPush) => Promise<number> = sendNativeToOwner): Promise<ReminderRun> {
    const stale = (agenda: Agenda | null) => !agenda || now.getTime() - agenda.builtAt >= AGENDA_LIFETIME;
    const seen = await redis.get<Agenda>(KEYS.reminderAgenda);
    if (seen && !stale(seen) && !Object.keys(dueNow(seen, now.getTime())).length) return { due: 0, sent: 0 };
    if (await redis.set(KEYS.reminderLock, now.getTime(), { nx: true, ex: LOCK_SECONDS }) === null) return { due: 0, sent: 0, busy: true };
    let outbox: Array<{ phone: string; value: SessionPush[] }> = [];
    let due = 0;
    try {
        const calendar = await redis.get<HolidayCalendar>(KEYS.adminCalendar) ?? getBundledCalendar();
        const current = await redis.get<Agenda>(KEYS.reminderAgenda);
        const agenda = !current || stale(current) ? await buildAgenda(redis, calendar, now, current) : current;
        const pending = dueNow(agenda, now.getTime());
        outbox = await forEachOwner(Object.keys(pending), phone =>
            composeOwner(redis, phone, pending[phone].map(([id]) => id), { ...calendar, fuseau: agenda.owners[phone].zone }, now));
        for (const { phone } of outbox) for (const [id, , to] of pending[phone]) { agenda.done[doneKey(phone, id)] = to; due++; }
        // Marqué AVANT l'envoi : un incident fait perdre un rappel, jamais sonner deux fois.
        await redis.set(KEYS.reminderAgenda, agenda);
        if (agenda !== current) await redis.set(KEYS.reminderPulse, now.getTime());
    } finally { await redis.del(KEYS.reminderLock); }
    const results = await forEachOwner(outbox.filter(({ value }) => value.length).map(({ phone }) => phone), async phone => {
        let sent = 0;
        for (const push of outbox.find(item => item.phone === phone)!.value) sent += await send(phone, push);
        return sent;
    });
    return { due, sent: results.reduce((total, { value }) => total + value, 0) };
}

/** Vrai si un planificateur est passé récemment : l'écran des réglages ne promet rien sans lui. */
export async function remindersRunning(redis: RedisClient, now = Date.now()): Promise<boolean> {
    const pulse = await redis.get<number>(KEYS.reminderPulse);
    return typeof pulse === 'number' && now - pulse < PULSE_LIFETIME;
}
