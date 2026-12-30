import assert from 'node:assert/strict';
import test from 'node:test';
import type { ClassInfo, LessonsData } from '../../src/types';
import type { HolidayCalendar } from '../../src/domain/calendar/calendar';
import { detectClassDateConflicts, detectTimetableOverlaps } from '../../src/domain/intelligence/planningConflicts';
import { forecastProgression, isBehindSchedule, theilSen } from '../../src/domain/intelligence/progressionForecast';
import { detectClassRosterIssue } from '../../src/domain/intelligence/pedagogicalBrainHelpers';
import { diagnosePedagogicalState } from '../../src/domain/intelligence/pedagogicalBrain';
import { pedagogicalTasks } from '../../src/domain/assistant/pedagogicalTasks';
import { guidanceFromDiagnosis } from '../../src/domain/assistant/classGuidance';
import { classGuidanceMessage } from '../../src/features/assistant/companionCopy';

const calendar: HolidayCalendar = { version: 1, pays: 'MA', fuseau: 'Africa/Casablanca',
  anneeScolaire: { libelle: '2026-2027', debut: '2026-09-07', fin: '2027-07-03' },
  joursFeries: [{ nom: 'Marche verte', date: '2026-11-06', type: 'national' }], vacances: [{ nom: 'Automne', debut: '2026-10-25', fin: '2026-11-01' }] };
const klass = (id: string, name = `Classe ${id}`): ClassInfo => ({ id, name, teacherName: '', subject: 'Mathématiques', color: '', createdAt: '2026-09-01' });
const mondayThursday = [{ weekday: 1 }, { weekday: 4 }];

/** Une séance par lundi et jeudi depuis la rentrée, `perSession` contenus datés chacune. */
const dailyLessons = (until: string, perSession: number, undated: number): LessonsData => {
  const items: { type: string; title: string; date?: string }[] = [];
  for (let day = Date.parse('2026-09-07T12:00:00Z'); day <= Date.parse(`${until}T12:00:00Z`); day += 86_400_000) {
    const date = new Date(day);
    const iso = date.toISOString().slice(0, 10);
    const free = (iso >= '2026-10-25' && iso <= '2026-11-01') || iso === '2026-11-06';
    if (![1, 4].includes(date.getUTCDay()) || free) continue;
    for (let n = 0; n < perSession; n += 1) items.push({ type: 'cours', title: `Cours ${iso} ${n}`, date: iso });
  }
  for (let n = 0; n < undated; n += 1) items.push({ type: 'exercice', title: `À venir ${n}` });
  return [{ type: 'chapter', title: 'Programme', items }];
};

test('Theil–Sen ignores an entry burst that would bend a least-squares fit', () => {
  const points = Array.from({ length: 12 }, (_, x) => ({ x, y: 2 * x }));
  points[6] = { x: 6, y: 60 };
  assert.equal(theilSen(points)?.slope, 2);
  assert.equal(theilSen([{ x: 0, y: 0 }, { x: 1, y: 1 }]), undefined);
});

test('the forecast flags a class whose pace cannot finish the programme, never a class on track', () => {
  const behind = forecastProgression(klass('a'), dailyLessons('2026-12-03', 1, 200), mondayThursday, {}, calendar, '2026-12-04');
  assert.ok(behind);
  assert.equal(behind.itemsPerSession, 1);
  assert.equal(behind.remainingItems, 200);
  assert.ok(behind.availableSessions > 0 && behind.availableSessions < 200);
  assert.ok(isBehindSchedule(behind));

  const onTrack = forecastProgression(klass('b'), dailyLessons('2026-12-03', 2, 20), mondayThursday, {}, calendar, '2026-12-04');
  assert.ok(onTrack);
  assert.equal(onTrack.itemsPerSession, 2);
  assert.equal(isBehindSchedule(onTrack), false);

  // Trop peu d'historique : aucune alerte sur trois séances.
  assert.equal(forecastProgression(klass('c'), dailyLessons('2026-09-14', 1, 200), mondayThursday, {}, calendar, '2026-09-15'), undefined);
  assert.equal(forecastProgression(klass('d'), dailyLessons('2026-12-03', 1, 200), [], {}, calendar, '2026-12-04'), undefined);
});

test('the forecast counts the lines of the table only: no free line, no hidden homework, no range left behind', () => {
  const lessons = dailyLessons('2026-12-03', 2, 20);
  const items = lessons[0].items as { type: string; title: string; date?: string }[];
  const forecast = (extra: typeof items) => forecastProgression(klass('a'), [{ ...lessons[0], items: extra }] as LessonsData,
    mondayThursday, {}, calendar, '2026-12-04')!;
  const base = forecast(items);
  const cluttered = forecast([...items, ...Array.from({ length: 40 }, () => ({ type: 'free', title: 'Note' })),
    ...Array.from({ length: 8 }, () => ({ type: 'devoir_maison', title: 'Devoir maison' }))]);
  assert.deepEqual(cluttered, base, 'des notes et des devoirs masqués ne créent aucun retard');
  const ranged = forecast(items.map((item, index) => item.date && index % 3 === 0 ? { ...item, date: `Du ${item.date} au 2026-12-31` } : item));
  assert.deepEqual(ranged, base, 'un contenu étalé sur plusieurs jours est traité dès le premier');
});

test('declared absences remove sessions from the remaining capacity', () => {
  const base = forecastProgression(klass('a'), dailyLessons('2026-12-03', 1, 200), mondayThursday, {}, calendar, '2026-12-04')!;
  const absent = forecastProgression(klass('a'), dailyLessons('2026-12-03', 1, 200), mondayThursday,
    { absences: [{ id: 'x', debut: '2027-01-04', fin: '2027-01-17' }] } as never, calendar, '2026-12-04')!;
  assert.equal(base.availableSessions - absent.availableSessions, 4);
});

test('timetable overlaps are reported once per pair of classes, on the first class', () => {
  const classes = [klass('1', 'TC 1'), klass('2', 'TC 2'), klass('3', 'TC 3')];
  const overlaps = detectTimetableOverlaps(classes, [
    { classId: '2', day: 1, slot: 2 }, { classId: '1', day: 1, slot: 2 }, { classId: '1', day: 3, slot: 4 },
    { classId: '2', day: 3, slot: 4 }, { classId: '3', day: 5, slot: 1 }, { classId: 'removed', day: 5, slot: 1 },
  ]);
  assert.deepEqual(overlaps, [{ classInfo: classes[0], kind: 'timetable-overlap', count: 2, otherClassName: 'TC 2' }]);
});

test('sessions dated on a holiday and future assessments on a day without class are both located', () => {
  const lessons: LessonsData = [{ type: 'chapter', title: 'Suites', items: [
    { type: 'cours', title: 'Ok', date: '2026-11-05' }, { type: 'cours', title: 'Férié', date: '2026-11-06' },
    { type: 'cours', title: 'Vacances', date: '2026-10-29' },
  ] }];
  const config = { timetable: [], schedules: [{ classId: 'a', slots: mondayThursday }],
    manualAssessments: { a: [
      { id: 'm1', type: 'controle' as const, num: 1, semestre: 1 as const, dateISO: '2026-12-09' },
      { id: 'm2', type: 'controle' as const, num: 2, semestre: 1 as const, dateISO: '2026-12-10' },
      { id: 'm0', type: 'controle' as const, num: 0, semestre: 1 as const, dateISO: '2026-10-28' },
    ] } };
  const conflicts = detectClassDateConflicts(klass('a'), lessons, config, config.schedules, calendar, '2026-12-04');
  assert.deepEqual(conflicts.map(item => [item.kind, item.count, item.sampleDate]), [
    ['assessment-unavailable', 1, '2026-12-09'],
    ['session-unavailable', 2, '2026-10-29'],
  ]);
});

test('the class-list check follows the evaluation policy chosen in the settings', () => {
  const lessons: LessonsData = [{ type: 'chapter', title: 'Suites', items: [{ type: 'devoir_maison', title: 'DM 1' }] }];
  const missing = detectClassRosterIssue(klass('a'), lessons, { timetable: [], schedules: [] });
  assert.equal(missing?.reason, 'missing-roster');
  const disabled = detectClassRosterIssue(klass('a'), lessons, { timetable: [], schedules: [],
    evaluationPolicy: { kinds: { maison: { students: false } }, version: 1, updatedAt: null } });
  assert.equal(disabled, undefined);
  const written = [{ type: 'chapter', title: 'Suites', items: [{ type: 'controle_continu', title: 'Contrôle 1' }] }] as LessonsData;
  assert.equal(detectClassRosterIssue(klass('a'), written, { timetable: [], schedules: [] }), undefined);
});

test('the central diagnosis raises planning conflicts before routine follow-ups and turns them into tasks', () => {
  const classes = [klass('1', 'TC 1'), klass('2', 'TC 2')];
  const config = { timetable: [{ classId: '1', day: 1, slot: 2 }, { classId: '2', day: 1, slot: 2 }],
    schedules: [{ classId: '1', slots: [{ weekday: 1 }] }, { classId: '2', slots: [{ weekday: 1 }] }] };
  const lessons: LessonsData = [{ type: 'chapter', title: 'Suites', items: [{ type: 'cours', title: 'Ok', date: '2026-11-30' }] }];
  const diagnosis = diagnosePedagogicalState({ classes, config, readLessons: () => lessons, today: '2026-12-04', calendar });
  assert.equal(diagnosis.step, 'planning-conflict');
  assert.equal(diagnosis.targetClass?.id, '1');
  const tasks = pedagogicalTasks(diagnosis);
  assert.ok(tasks.some(task => task.id === '1:conflict-timetable-overlap' && task.priority > 80));
});

test('when nothing needs fixing, the robot reports the real pace and the projected end of the programme', () => {
  const classes = [klass('a', 'TC 1')];
  const config = { timetable: [{ classId: 'a', day: 1, slot: 2 }, { classId: 'a', day: 4, slot: 2 }], schedules: [{ classId: 'a', slots: mondayThursday }] };
  const diagnosis = diagnosePedagogicalState({ classes, config, readLessons: () => dailyLessons('2026-12-03', 2, 20), today: '2026-12-04', calendar });
  assert.equal(diagnosis.step, 'ready');
  const forecast = diagnosis.paceForecasts?.[0];
  assert.ok(forecast?.projectedFinish && forecast.projectedFinish > '2026-12-04' && forecast.projectedFinish <= forecast.teachingEnd);
  const guidance = guidanceFromDiagnosis(diagnosis);
  assert.equal(guidance.step === 'ready' && guidance.pace?.itemsPerSession, 2);
  for (const [locale, pattern] of [['fr', /Rythme réel/], ['ar', /الإيقاع الفعلي/], ['en', /Real pace/]] as const) {
    assert.match(classGuidanceMessage(guidance, locale).detail, pattern);
  }
});
