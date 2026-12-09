import assert from 'node:assert/strict';
import test from 'node:test';
import type { ClassInfo, LessonsData } from '../../src/types';
import type { HolidayCalendar } from '../../src/domain/calendar/calendar';
import {
  ALL_OFFERS_KEY, parseMemory, postponeMessage, postponedKeys, pruneMemory, recordMessageView, type CompanionMemory,
} from '../../src/domain/assistant/companionMemory';
import { evaluateCompanion, type CompanionBrainInput } from '../../src/domain/assistant/companionBrain';
import { companionMessage } from '../../src/features/assistant/companionPresentation';
import { withBriefing } from '../../src/features/assistant/companionBriefingCopy';

const HOUR = 3_600_000;
const now = Date.parse('2026-12-04T09:00:00Z');

test('« Plus tard » postpones each kind of message for a duration that fits it', () => {
  let memory: CompanionMemory = {};
  memory = postponeMessage(memory, 'task:1:conflict-timetable-overlap', now);
  memory = postponeMessage(memory, 'install-app', now);
  memory = postponeMessage(memory, 'offer:a', now);
  const soon = postponedKeys(memory, now + HOUR);
  assert.deepEqual([...soon.taskIds], ['1:conflict-timetable-overlap']);
  assert.deepEqual([...soon.classIds], ['a']);
  assert.deepEqual([...soon.messageKeys], ['install-app']);
  assert.equal(soon.offersPaused, true, 'declining one offer pauses every offer');
  // A real problem comes back the next day; optional prompts stay away for weeks.
  const tomorrow = postponedKeys(memory, now + 21 * HOUR);
  assert.equal(tomorrow.taskIds.size, 0);
  assert.equal(tomorrow.messageKeys.has('install-app'), true);
  assert.equal(tomorrow.offersPaused, true);
});

test('an optional message seen on three different days retires itself; a real problem never does', () => {
  let memory: CompanionMemory = {};
  for (const [index, day] of ['2026-12-01', '2026-12-01', '2026-12-02', '2026-12-03'].entries()) {
    memory = recordMessageView(memory, 'enable-notifications', day, now + index * HOUR);
    memory = recordMessageView(memory, 'task:1:issue', day, now + index * HOUR);
  }
  const state = postponedKeys(memory, now + 4 * HOUR);
  assert.equal(state.messageKeys.has('enable-notifications'), true);
  assert.equal(state.taskIds.has('1:issue'), false);
  assert.equal(memory['task:1:issue'].days, 3, 'several openings on the same day count once');
  // Retiring an offer through views also pauses the other classes' offers.
  let offers: CompanionMemory = {};
  for (const day of ['2026-12-01', '2026-12-02', '2026-12-03']) offers = recordMessageView(offers, 'offer:b', day, now);
  assert.equal(offers[ALL_OFFERS_KEY]?.until !== undefined, true);
});

test('stored memory is validated and pruned so it stays small and harmless', () => {
  assert.deepEqual(parseMemory('not json'), {});
  assert.deepEqual(parseMemory('[1,2]'), {});
  const parsed = parseMemory(JSON.stringify({ 'task:x': { until: now + HOUR, days: 2.7, lastDay: 'yesterday' }, 'offer:y': 'bad' }));
  assert.deepEqual(parsed, { 'task:x': { until: now + HOUR, days: 2 } });
  const pruned = pruneMemory({ old: { until: now - HOUR }, seen: { days: 1, lastDay: '2026-12-03' }, stale: { days: 1, lastDay: '2026-09-01' } }, now);
  assert.deepEqual(Object.keys(pruned), ['seen']);
});

const calendar: HolidayCalendar = { version: 1, pays: 'MA', fuseau: 'Africa/Casablanca',
  anneeScolaire: { libelle: '2026-2027', debut: '2026-09-07', fin: '2027-07-03' }, joursFeries: [], vacances: [] };
const klass = (id: string): ClassInfo => ({ id, name: `TC ${id}`, teacherName: '', subject: 'Mathématiques', color: '', createdAt: '2026-09-01' });
const broken: LessonsData = [{ type: 'chapter', title: 'Suites', items: [{ type: 'cours', title: 'A', description: '$x', date: '2026-11-30' }] }];
const valid: LessonsData = [{ type: 'chapter', title: 'Suites', items: [{ type: 'cours', title: 'A', date: '2026-11-30' }] }];
const input = (patch: Partial<CompanionBrainInput> = {}): CompanionBrainInput => ({
  classes: ['1', '2', '3'].map(klass), config: { timetable: [1, 2, 3].map(id => ({ classId: String(id), day: 1, slot: id })) },
  calendar, today: '2026-12-04', now, offersEnabled: false, readLessons: () => broken,
  services: { authenticated: true, online: true, syncStatus: 'synced', transfer: 'ready', inboxLoaded: true, inboxFailed: false, messages: [] },
  ...patch,
});

test('findings can be browsed back and forth with their position, without postponing them', () => {
  const first = evaluateCompanion(input());
  assert.deepEqual(first.taskPosition, { index: 1, total: 3 });
  const second = evaluateCompanion(input({ selectedTaskId: first.nextTaskId }));
  assert.deepEqual(second.taskPosition, { index: 2, total: 3 });
  assert.equal(second.previousTaskId, first.selectedTask?.id);
  const back = evaluateCompanion(input({ selectedTaskId: second.previousTaskId }));
  assert.equal(back.selectedTask?.id, first.selectedTask?.id);
  // A single finding has nothing to browse.
  const single = evaluateCompanion(input({ readLessons: id => (id === '1' ? broken : valid) }));
  assert.equal(single.taskPosition, undefined);
});

test('a calm robot gives a briefing built from real data rather than a fixed sentence', () => {
  const calm = evaluateCompanion(input({ readLessons: () => valid }));
  assert.equal(calm.guidance.step, 'ready');
  assert.equal(calm.briefing?.checkedClasses, 3);
  const message = companionMessage(calm, 'fr', '2026-12-04', false);
  assert.deepEqual(message.facts, [{ label: 'Cahiers relus', value: '3 · rien à corriger' }]);
  const upcoming = withBriefing({ id: 'next-session', title: 'Prochaine séance', detail: 'TC 1 · lundi' }, {
    nextSession: { classId: '1', className: 'TC 1', label: 'lundi' }, checkedClasses: 2,
    pace: { classId: '1', className: 'TC 1', itemsPerSession: 1.5, availableSessions: 40, teachingEnd: '2027-06-05', projectedFinish: '2027-05-20' },
  }, 'fr');
  assert.deepEqual(upcoming.facts?.map(fact => fact.value), ['1,5 contenu/séance', 'vers le 20 mai', '2 · rien à corriger']);
  for (const locale of ['ar', 'en'] as const) assert.equal(withBriefing(upcoming, { checkedClasses: 1 }, locale).facts?.length, 1);
});
