import assert from 'node:assert/strict';
import test from 'node:test';
import handler from '../../api/reminders.js';
import { remindersRunning, runSessionReminders, zoneForOffset } from '../../api/_lib/sessionReminders.js';
import { KEYS, type RedisClient } from '../../api/_lib/redis.js';
import type { SessionPush } from '../../api/_lib/fcm.js';
import { detectSessionAlerts } from '../../src/domain/notifications/sessionAlertEngine';
import { sessionNotificationCopy } from '../../src/domain/notifications/sessionNotificationCopy';
import { getBundledCalendar } from '../../src/domain/calendar/calendar';
import type { ClassInfo } from '../../src/types';

const AMAL = '212600000001', SAMI = '212600000002';
const classes = [{ id: 'a', name: '1AC 1' }, { id: 'b', name: '2AC 2' }] as ClassInfo[];
const device = (offset?: number) => ({ token: 'https://push.test/x', binding: 'liaison-0000000001', locale: 'fr', web: { p256dh: 'k', auth: 'a' }, ...(offset === undefined ? {} : { clock: { offset, at: 1 } }) });
// Lundi 14 septembre 2026, 14 h – 16 h.
const timetable = [{ day: 1, slot: 4, classId: 'a' }, { day: 1, slot: 5, classId: 'a' }];
const dated = (date: string) => ({ lessonsData: [{ type: 'chapter', title: 'Fractions', sections: [{ name: 'I', items: [{ type: 'definition', title: 'Quotient', date }] }] }] });

/** Magasin en mémoire : JSON à l'aller et au retour, comme les deux vrais. */
function store(accounts: Record<string, { settings?: object; offset?: number; lessons?: Record<string, object>; blocked?: boolean; timetable?: object[] }>) {
  const data = new Map<string, string>();
  const reads: string[] = [];
  const put = (key: string, value: unknown) => data.set(key, JSON.stringify(value));
  const read = (key: string) => { reads.push(key); const raw = data.get(key); return raw === undefined ? null : JSON.parse(raw); };
  put(KEYS.nativePushOwners, Object.fromEntries(Object.keys(accounts).map((phone, index) => [`jeton${index}`, phone])));
  for (const [phone, account] of Object.entries(accounts)) {
    put(KEYS.user(phone), { phone, blocked: account.blocked });
    put(KEYS.nativePushDevices(phone), { d: device('offset' in account ? account.offset : 60) });
    put(KEYS.classes(phone), { classes, timetable: account.timetable ?? timetable, settings: account.settings ?? {} });
    for (const [id, lessons] of Object.entries(account.lessons ?? {})) put(KEYS.lessons(phone, id), lessons);
  }
  const redis = {
    get: async (key: string) => read(key), hgetall: async (key: string) => read(key),
    set: async (key: string, value: unknown, options?: { nx?: boolean }) => { if (options?.nx && data.has(key)) return null; put(key, value); return 'OK'; },
    del: async (key: string) => { data.delete(key); return 1; },
  } as unknown as RedisClient;
  const pushes: Array<{ phone: string; push: SessionPush }> = [];
  const tick = (clock: string, zone = '+01:00') => runSessionReminders(redis, new Date(`2026-09-14T${clock}${zone}`),
    async (phone, push) => { pushes.push({ phone, push }); return 1; });
  return { redis, put, data, reads, pushes, tick };
}

test('fin de séance : un seul envoi, au même instant et avec le même texte que la page', async () => {
  const { tick, pushes } = store({ [AMAL]: {} });
  assert.deepEqual(await tick('15:49:05'), { due: 0, sent: 0 });
  assert.deepEqual(await tick('15:50:05'), { due: 1, sent: 1 });
  await tick('15:51:05'); await tick('15:54:05');
  assert.equal(pushes.length, 1);
  const { push } = pushes[0];
  const local = detectSessionAlerts({ timetable } as never, classes, getBundledCalendar(), new Date('2026-09-14T15:50:05+01:00'), () => true).events[0];
  assert.deepEqual([push.tag, push.kind, push.url], [local.id, 'session-reminder', '/#/classe/a']);
  assert.deepEqual(push.text('fr'), sessionNotificationCopy('end', ['a'], classes, 'fr', 5));
  assert.equal(push.ttl, 295, 'le service de push l’abandonne à la sonnerie');
});

test('un passage manqué est rattrapé tant que le rappel a un sens, jamais après la sonnerie', async () => {
  const late = store({ [AMAL]: {} });
  await late.tick('15:40:00'); await late.tick('15:53:00');
  assert.deepEqual(late.pushes[0].push.text('fr'), sessionNotificationCopy('end', ['a'], classes, 'fr', 2));
  const over = store({ [AMAL]: {} });
  await over.tick('15:40:00'); await over.tick('15:56:00');
  assert.equal(over.pushes.length, 0);
});

test('séance à dater : seulement si le cahier synchronisé n’a aucun contenu daté du jour', async () => {
  const forgotten = store({ [AMAL]: { lessons: { a: dated('2026-09-07') } } });
  await forgotten.tick('15:40:00'); await forgotten.tick('16:05:00'); await forgotten.tick('16:06:00');
  assert.deepEqual(forgotten.pushes.map(item => item.push.kind), ['missing-date']);
  const done = store({ [AMAL]: { lessons: { a: dated('2026-09-14') } } });
  await done.tick('15:40:00'); await done.tick('16:05:00');
  assert.equal(done.pushes.length, 0);
  const unknown = store({ [AMAL]: {} });
  await unknown.tick('15:40:00'); await unknown.tick('16:05:00');
  assert.equal(unknown.pushes.length, 0, 'cahier jamais synchronisé : le serveur se tait');
});

test('réglages relus à l’envoi : rappels coupés, absence, compte bloqué', async () => {
  for (const change of [
    { settings: { notify: { enabled: false } } }, { settings: { notify: { sessionEndReminderEnabled: false } } },
    { settings: { absences: [{ debut: '2026-09-14', fin: '2026-09-14' }] } }, { blocked: true }, { timetable: [] },
  ]) {
    const { tick, pushes, put } = store({ [AMAL]: {} });
    await tick('15:40:00');
    // Modifié après la préparation de l'agenda.
    if ('blocked' in change) put(KEYS.user(AMAL), { phone: AMAL, blocked: true });
    else put(KEYS.classes(AMAL), { classes, timetable: 'timetable' in change ? change.timetable : timetable, settings: 'settings' in change ? change.settings : {} });
    await tick('15:50:00');
    assert.equal(pushes.length, 0, JSON.stringify(change));
  }
});

test('l’heure du téléphone fait foi, même si le serveur ignore le changement marocain', async () => {
  const { tick, pushes } = store({ [AMAL]: { offset: 0 }, [SAMI]: { offset: 60 } });
  await tick('14:40:00', 'Z'); await tick('14:50:00', 'Z');
  assert.deepEqual(pushes.map(item => item.phone), [SAMI]);
  await tick('15:50:00', 'Z');
  assert.deepEqual(pushes.map(item => item.phone), [SAMI, AMAL]);
  assert.deepEqual([60, 0, -120, 30, undefined, 9999].map(offset => zoneForOffset(offset, 'Africa/Casablanca')),
    ['Etc/GMT-1', 'Etc/GMT', 'Etc/GMT+2', 'Africa/Casablanca', 'Africa/Casablanca', 'Africa/Casablanca']);
});

test('un compte illisible ne prive pas les autres, et deux passages simultanés n’envoient qu’une fois', async () => {
  const { tick, pushes, put } = store({ [AMAL]: {}, [SAMI]: {} });
  put(KEYS.classes(AMAL), { classes: 'illisible', timetable: 4 });
  await tick('15:40:00');
  const runs = await Promise.all([tick('15:50:00'), tick('15:50:01')]);
  assert.deepEqual(pushes.map(item => item.phone), [SAMI]);
  assert.equal(runs.filter(run => run.busy).length, 1);
});

test('un passage ordinaire ne lit qu’un document ; l’état affiché suit le planificateur', async () => {
  const { tick, reads, redis } = store({ [AMAL]: {}, [SAMI]: {} });
  await tick('10:00:00'); reads.length = 0;
  await tick('10:01:00');
  assert.deepEqual(reads, [KEYS.reminderAgenda]);
  const at = Date.parse('2026-09-14T10:00:00+01:00');
  assert.equal(await remindersRunning(redis, at + 60_000), true);
  assert.equal(await remindersRunning(redis, at + 3 * 3600_000), false, 'planificateur arrêté');
  assert.equal(await remindersRunning(store({}).redis, at), false, 'jamais branché');
});

test('la route reste fermée sans secret, ou avec un mauvais', async () => {
  const before = process.env.CRON_SECRET;
  const call = async (method: string, authorization?: string) => {
    let status = 0;
    const res = { setHeader() {}, status(code: number) { status = code; return res; }, json() {}, end() {} };
    await handler({ method, headers: { authorization } } as never, res as never);
    return status;
  };
  try {
    delete process.env.CRON_SECRET;
    assert.equal(await call('GET', 'Bearer '), 503);
    process.env.CRON_SECRET = 'court';
    assert.equal(await call('GET', 'Bearer court'), 503);
    process.env.CRON_SECRET = 'un-secret-assez-long-0001';
    assert.equal(await call('GET'), 401);
    assert.equal(await call('GET', 'Bearer autre'), 401);
    assert.equal(await call('PUT', 'Bearer un-secret-assez-long-0001'), 405);
    assert.equal(await call('GET', 'Bearer un-secret-assez-long-0001'), 503, 'clés VAPID absentes');
  } finally { if (before === undefined) delete process.env.CRON_SECRET; else process.env.CRON_SECRET = before; }
});
