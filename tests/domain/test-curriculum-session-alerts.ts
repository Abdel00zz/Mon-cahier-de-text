import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { assertValidClasses, assertValidSyncSettings } from '../../api/_lib/validate';
import { withTeacherClassSettings } from '../../src/domain/classes/classTeacherSettings';
import { detectSessionAlerts, moroccoClockMinutes } from '../../src/domain/notifications/sessionAlertEngine';
import { getHourSlots, normalizeTimetableClock, resolveTimetableClock } from '../../src/domain/calendar/timetable';
import { prioritizeActiveClasses, resolveDashboardClassOrder } from '../../src/domain/classes/classOrder';
import type { AppConfig, ClassInfo, NotificationSettings } from '../../src/types';
import type { HolidayCalendar } from '../../src/domain/calendar/calendar';

const classInfo: ClassInfo = { id: 'c1', name: '1AC 1', level: '1AC', cycle: 'college', subject: 'Mathématiques', teacherName: '', color: '', createdAt: '2026-09-01' };
const calendar: HolidayCalendar = { version: 1, pays: 'Maroc', fuseau: 'Africa/Casablanca', anneeScolaire: { libelle: '2026-2027', debut: '2026-09-07', fin: '2027-06-30' }, joursFeries: [], vacances: [] };
const config: AppConfig = { establishmentName: '', defaultTeacherName: '', printShowDescriptions: true, timetable: [{ day: 1, slot: 0, classId: 'c1' }, { day: 1, slot: 1, classId: 'c1' }], notificationSettings: { enabled: true, pushEnabled: false, sessionVibration: false, sessionEndReminderEnabled: true, missingDateReminderEnabled: true, quietDuringVacations: true, gapThreshold: 2, inactivityThresholdDays: 5 } };
const detect = (time: string, patch: Partial<AppConfig> = {}, dated = false) => detectSessionAlerts({ ...config, ...patch }, [classInfo], calendar, new Date(`2026-09-14T${time}+01:00`), () => dated);

test('offline workspace reads its saved timetable for the current session, independently of push and cloud', () => {
  const restored: AppConfig = JSON.parse(JSON.stringify({ ...config, notificationSettings: { ...config.notificationSettings, enabled: false } }));
  assert.equal(detectSessionAlerts(restored, [classInfo], calendar, new Date('2026-09-14T08:30:00+01:00'), () => false).current[0]?.classId, 'c1');
  assert.match(readFileSync('src/app/App.tsx', 'utf8'), /useSessionAlerts\([^;]+authStatus === 'offline' && !!authUser/);
  const hook = readFileSync('src/hooks/useSessionAlerts.ts', 'utf8');
  assert.ok(hook.indexOf('setCurrent(previous => previous.key === initialKey') < hook.indexOf('await loadHolidayCalendar()'), 'the indicator does not wait for the cloud calendar');
});

test('one reminder at 09:50 for a continuous 08–10 session, independent of vibration', () => {
  assert.equal(detect('08:55:00').events.length, 0);
  assert.equal(detect('09:49:59').events.length, 0);
  assert.equal(detect('09:50:00').events[0]?.kind, 'end');
  assert.equal(detect('09:50:59').events.length, 1);
  assert.equal(detect('10:00:00').events[0]?.kind, 'missing');
});
test('a phone that wakes late still gives a useful reminder, never after the bell nor hours later', () => {
  assert.deepEqual([detect('09:53:30').events[0]?.kind, detect('09:53:30').events[0]?.remainingMinutes], ['end', 2]);
  assert.ok(!detect('09:55:00').events.some(event => event.kind === 'end'));
  assert.equal(detect('10:59:00').events[0]?.kind, 'missing');
  assert.equal(detect('10:59:00').events[0]?.id, detect('10:00:00').events[0]?.id, 'same identity: the claim registry delivers it once');
  assert.equal(detect('11:00:00').events.length, 0);
});
test('legacy profiles enable omitted session alert options by default', () => {
  const legacySettings: NotificationSettings = { ...config.notificationSettings! };
  delete legacySettings.sessionEndReminderEnabled;
  delete legacySettings.missingDateReminderEnabled;
  delete legacySettings.sessionReminderMinutes;
  delete legacySettings.missingDateReminderMinutes;
  assert.equal(detect('09:50:00', { notificationSettings: legacySettings }).events[0]?.kind, 'end');
  assert.equal(detect('10:00:00', { notificationSettings: legacySettings }).events[0]?.kind, 'missing');
});
test('configurable lead and grace, missing dates checked before generating events', () => {
  const notificationSettings = { ...config.notificationSettings!, sessionReminderMinutes: 5, missingDateReminderMinutes: 10 };
    assert.equal(detect('09:50:00', { notificationSettings }).events[0]?.kind, 'end');
    assert.equal(detect('09:50:00', { notificationSettings }).events[0]?.remainingMinutes, 5);
  assert.equal(detect('10:05:00', { notificationSettings }).events[0]?.kind, 'missing');
  assert.equal(detect('10:05:00', { notificationSettings }, true).events.length, 0);
  assert.equal(detect('11:10:00', { notificationSettings }).events.length, 0);
});
test('master switch, teacher absences, deleted classes and holidays silence alerts', () => {
  assert.equal(detect('09:55:00', { notificationSettings: { ...config.notificationSettings!, enabled: false } }).events.length, 0);
  assert.equal(detect('09:55:00', { absences: [{ debut: '2026-09-14', fin: '2026-09-14' }] }).events.length, 0);
  assert.equal(detectSessionAlerts(config, [], calendar, new Date('2026-09-14T09:55:00+01:00'), () => false).events.length, 0);
  const holiday = { ...calendar, vacances: [{ debut: '2026-09-14', fin: '2026-09-14', nom: 'Congé' }] };
  assert.equal(detectSessionAlerts(config, [classInfo], holiday, new Date('2026-09-14T09:55:00+01:00'), () => false).events.length, 0);
});

test('Sunday rest suppresses legacy session alerts and automatic current-class navigation', () => {
  const sundayConfig = { ...config, timetable: [{ day: 0, slot: 0, classId: classInfo.id }], notificationSettings: { ...config.notificationSettings!, quietDuringVacations: false } };
  for (const time of ['08:30:00', '08:55:00', '09:05:00']) {
    const result = detectSessionAlerts(sundayConfig, [classInfo], calendar, new Date(`2026-09-13T${time}+01:00`), () => false);
    assert.deepEqual(result.current, []);
    assert.deepEqual(result.events, []);
  }
  const saturday = detectSessionAlerts({ ...sundayConfig, timetable: [{ day: 6, slot: 0, classId: classInfo.id }] }, [classInfo], calendar, new Date('2026-09-12T08:50:00+01:00'), () => false);
  assert.equal(saturday.current.length, 1);
  assert.equal(saturday.events.length, 1);
});

test('current session has a strict end boundary and lunch is not a continuous session', () => {
  assert.equal(detect('09:54:59').current.length, 1); assert.equal(detect('09:55:00').current.length, 0);
  const timetable = [{ day: 1, slot: 3, classId: 'c1' }, { day: 1, slot: 4, classId: 'c1' }];
  assert.equal(detect('11:55:00', { timetable }).events[0]?.kind, 'end'); assert.equal(detect('12:30:00', { timetable }).current.length, 0);
});
test('global timetable clock translates every slot without changing duration or lunch', () => {
  const slots = getHourSlots(30);
  assert.equal(slots[0].startMin, 7 * 60 + 55 + 30);
  assert.equal(slots.at(-1)?.endMin, 18 * 60 + 30);
  assert.ok(slots.every((slot, index) => slot.endMin - slot.startMin === (index % 4 === 2 ? 55 : 60)));
  assert.ok(slots.every(slot => slot.displayEndMin - slot.displayStartMin === 60));
  assert.equal(slots[4].lunchBefore, true);
  assert.equal(slots[4].startMin - slots[3].endMin, 115);
  assert.equal(normalizeTimetableClock({ offsetMinutes: 7, version: 9, updatedAt: '2026-09-08T00:00:00Z' }).offsetMinutes, 0);
});
test('global timetable clock shifts live sessions and reminders together', () => {
  const timetableClock = { offsetMinutes: 30, version: 1, updatedAt: '2026-09-08T00:00:00Z' };
  assert.equal(detect('08:15:00', { timetableClock }).current.length, 0);
  assert.equal(detect('08:45:00', { timetableClock }).current.length, 1);
  assert.equal(detect('10:20:00', { timetableClock }).events[0]?.kind, 'end');
  assert.equal(detect('10:30:00', { timetableClock }).current.length, 0);
});
test('a user timetable override wins over global time and can inherit it again', () => {
  const globalClock = { offsetMinutes: 30, version: 2, updatedAt: '2026-09-08T00:00:00Z' };
  const personalized = resolveTimetableClock(globalClock, { offsetMinutes: -30, version: 4, updatedAt: '2026-09-08T01:00:00Z' });
  assert.equal(personalized.offsetMinutes, -30);
  assert.equal(personalized.version, 4);
  assert.deepEqual(resolveTimetableClock(globalClock, { offsetMinutes: null, version: 5, updatedAt: '2026-09-08T02:00:00Z' }), globalClock);
});
test('dashboard class order is stable, filter-safe and strictly validated at sync boundary', () => {
  const ordered = resolveDashboardClassOrder([
    { ...classInfo, id: 'a', createdAt: '2026-09-01' },
    { ...classInfo, id: 'b', createdAt: '2026-09-04' },
    { ...classInfo, id: 'c', createdAt: '2026-09-03' },
    { ...classInfo, id: 'd', createdAt: '2026-09-02' },
  ], ['a', 'ghost', 'a']);
  assert.deepEqual(ordered, ['a', 'b', 'c', 'd']);
  assert.deepEqual(assertValidSyncSettings({ dashboardClassOrder: ['a', 'b'] }, new Set(['a', 'b']))?.dashboardClassOrder, ['a', 'b']);
  assert.throws(() => assertValidSyncSettings({ dashboardClassOrder: ['a', 'a'] }, new Set(['a'])));
  assert.throws(() => assertValidSyncSettings({ dashboardClassOrder: ['ghost'] }, new Set(['a'])));
});
test('active class moves first without mutating the saved order or class objects', () => {
  const classes = ['a', 'b', 'c', 'd'].map(id => ({ id }));
  const result = prioritizeActiveClasses(classes, new Set(['c']));
  assert.deepEqual(result.map(c => c.id), ['c', 'a', 'b', 'd']);
  assert.deepEqual(classes.map(c => c.id), ['a', 'b', 'c', 'd']);
  assert.equal(result[0], classes[2]);
  assert.equal(prioritizeActiveClasses(classes, new Set()), classes);
});

test('simultaneous active classes stay stable; filters never reintroduce hidden classes', () => {
  const classes = ['a', 'b', 'c', 'd'].map(id => ({ id }));
  assert.deepEqual(prioritizeActiveClasses(classes, new Set(['d', 'b'])).map(c => c.id), ['b', 'd', 'a', 'c']);
  const filtered = classes.filter(c => c.id !== 'b');
  assert.deepEqual(prioritizeActiveClasses(filtered, new Set(['b', 'd'])).map(c => c.id), ['d', 'a', 'c']);
  assert.equal(prioritizeActiveClasses(classes, new Set(['a', 'b'])), classes);
  assert.equal(prioritizeActiveClasses(classes, new Set(['deleted'])), classes);
});

test('session handover and end derive order from the baseline, never the previous promotion', () => {
  const classes = ['a', 'b', 'c'].map(id => ({ id }));
  assert.deepEqual(prioritizeActiveClasses(classes, new Set(['c'])).map(c => c.id), ['c', 'a', 'b']);
  assert.deepEqual(prioritizeActiveClasses(classes, new Set(['b'])).map(c => c.id), ['b', 'a', 'c']);
  assert.deepEqual(prioritizeActiveClasses(classes, new Set()).map(c => c.id), ['a', 'b', 'c']);
  assert.deepEqual(prioritizeActiveClasses([], new Set(['c'])), []);
});

test('simultaneous classes form one event, keeping all navigation targets', () => {
  const other = { ...classInfo, id: 'c2' };
  const result = detectSessionAlerts({ ...config, timetable: [...config.timetable!, { day: 1, slot: 1, classId: 'c2' }] }, [classInfo, other], calendar, new Date('2026-09-14T09:50:00+01:00'), () => false);
  assert.equal(result.events.length, 1); assert.deepEqual(result.events[0].classIds, ['c1', 'c2']);
});
test('Morocco timezone, including Ramadan offset, is independent of the device', () => {
  assert.equal(moroccoClockMinutes(new Date('2026-09-14T08:59:00Z')), 9 * 60 + 59);
  assert.equal(moroccoClockMinutes(new Date('2026-02-23T08:59:00Z')), 8 * 60 + 59);
});

test('dashboard identifies the live session on its class card without a duplicate banner', () => {
  const dashboard = readFileSync('src/features/dashboard/Dashboard.tsx', 'utf8');
  // Le détecteur partagé alimente uniquement le repère de la carte.
  assert.match(dashboard, /const activeSessionClassIds = useMemo/, 'Le tableau de bord reçoit les classes actives');
  assert.doesNotMatch(dashboard, /SessionLiveBanner|data-session-banner/);
  const card = readFileSync('src/features/dashboard/ClassCard.tsx', 'utf8');
  assert.match(card, /data-session-active=\{isActiveSession \? 'true' : undefined\}/);
  assert.doesNotMatch(card, /class-card__live|welcome\.nowTitle/, 'aucun badge textuel dans la carte');
  assert.doesNotMatch(card, /ActiveSessionGlass/, 'le repère actif reste calme');
  assert.match(dashboard, /isActiveSession=\{isActiveSession\}/);
  const effects = ['src/features/dashboard/classCardsBase.css', 'src/features/dashboard/classCards.css'].map(path => readFileSync(path, 'utf8')).join('\n');
  assert.match(effects, /prefers-reduced-motion/, 'Animation adaptée au mouvement réduit');
});
test('administrative class identity stays authoritative while teacher settings are preserved', () => {
  const admin = { ...classInfo, name: '1AC 2', teacherName: 'Direction' };
  const teacher = { ...classInfo, name: 'Changed client name', courseStartDate: '2026-09-21', notebookContentOrigin: 'personal' as const };
  const result = assertValidClasses([withTeacherClassSettings(admin, teacher)])[0];
  assert.equal(result.name, admin.name);
  assert.equal(result.teacherName, admin.teacherName);
  assert.equal(result.courseStartDate, teacher.courseStartDate);
  assert.equal(result.notebookContentOrigin, 'personal');
});
test('remote clears remove stale local dates instead of resurrecting them', () => {
  const local = { ...classInfo, courseStartDate: '2026-09-14' };
  assert.equal(withTeacherClassSettings({ ...local, ...classInfo }, classInfo).courseStartDate, undefined);
});
test('legacy curriculum links sent by old clients are dropped at the sync boundary', () => {
  const legacy = { ...classInfo, curriculumSourceId: '1ac-mouzoun', curriculumChapterMatches: { a: [{ index: 0, title: 'A' }] } } as ClassInfo;
  const [result] = assertValidClasses([legacy]);
  assert.equal('curriculumSourceId' in result, false);
  assert.equal('curriculumChapterMatches' in result, false);
});
