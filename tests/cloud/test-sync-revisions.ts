import test from 'node:test';
import assert from 'node:assert/strict';
import type { ApiRequest } from '../../api/_lib/http';
import { signSession, SESSION_COOKIE } from '../../api/_lib/auth';
import { acceptsWrite, baseRevisionOf, revisionOf } from '../../src/domain/sync/revisions';
import { mergeNotebooks } from '../../src/domain/sync/threeWayMerge';
import type { ClassInfo, LessonsData } from '../../src/types';

/* Stockage en mémoire derrière le protocole REST d'Upstash : le vrai client et
   le vrai script atomique (comparer-puis-écrire de la révision du compte) sont exercés. */
const store = new Map<string, string>();
const hashes = new Map<string, Map<string, string>>();
const run = ([command, ...args]: string[]): unknown => {
  switch (command.toUpperCase()) {
    case 'GET': return store.get(args[0]) ?? null;
    case 'SET': store.set(args[0], args[1]); return 'OK';
    case 'DEL': return Number(store.delete(args[0]));
    case 'HGET': return hashes.get(args[0])?.get(args[1]) ?? null;
    case 'HSET': (hashes.get(args[0]) ?? hashes.set(args[0], new Map()).get(args[0])!).set(args[1], args[2]); return 1;
    case 'EVAL': {
      // Script de beginAccountWrite : KEYS = révision, compte ; ARGV = attendue, suivante, commandes.
      const [, , revisionKey, userKey, expected, next, commands] = args;
      if ((store.get(revisionKey) ?? '') !== expected) return 0;
      if (!store.has(userKey)) return -1;
      for (const entry of JSON.parse(commands) as string[][]) run(entry);
      store.set(revisionKey, next);
      return 1;
    }
    default: throw new Error(`commande non simulée : ${command}`);
  }
};
const encode = (value: unknown): unknown => typeof value === 'string' ? Buffer.from(value).toString('base64')
  : Array.isArray(value) ? value.map(encode) : value;
globalThis.fetch = (async (_url: unknown, init: RequestInit) => {
  const body = JSON.parse(String(init.body)) as string[] | string[][];
  // Comme le vrai serveur : base64 seulement si le client le demande (selon la version du SDK).
  const base64 = Object.entries(init.headers ?? {}).some(([name, value]) => name.toLowerCase() === 'upstash-encoding' && value === 'base64');
  const answer = (command: string[]) => ({ result: base64 ? encode(run(command)) : run(command) });
  const reply = Array.isArray(body[0]) // pipeline : une réponse par commande
    ? (body as string[][]).map(answer)
    : answer(body as string[]);
  return new Response(JSON.stringify(reply), { headers: { 'content-type': 'application/json' } });
}) as typeof fetch;
process.env.UPSTASH_REDIS_REST_URL = 'https://memory.invalid';
process.env.UPSTASH_REDIS_REST_TOKEN = 'memory';
process.env.AUTH_SECRET = 'test-only-secret-with-sufficient-length-0123456789';
const { default: syncHandler } = await import('../../api/sync');

const owner = '0600000001';
store.set(`user:${owner}`, JSON.stringify({ phone: owner, nom: 'Test', prenom: 'Prof' }));
const cookie = `${SESSION_COOKIE}=${await signSession({ phone: owner }, 3600)}`;

const call = async (request: Omit<ApiRequest, 'headers'>) => {
  let status = 0;
  let body: any;
  await syncHandler({ ...request, headers: { cookie, 'x-workspace-owner': owner } }, {
    status(code) { status = code; return this; },
    json(value) { body = value; },
    setHeader() {},
    end() {},
  });
  return { status, body };
};

const classInfo: ClassInfo = { id: 'c1', name: '1BAC 1', subject: 'Mathématiques', teacherName: 'Prof', color: '', createdAt: '2026-09-01T00:00:00.000Z' };
const push = (lessons: Array<{ lessonsData: LessonsData; updatedAt: string; baseRev?: number }>, extra: Record<string, unknown> = {}) =>
  call({ method: 'POST', body: { classes: [classInfo], schedules: [], timetable: [], lessons: lessons.map(entry => ({ classId: 'c1', ...entry })), ...extra } });

test('règle de révision : comparer-puis-écrire, repli historique pour les anciens clients', () => {
  assert.equal(revisionOf(undefined), 0);
  assert.equal(revisionOf(-3), 0);
  assert.equal(revisionOf(4), 4);
  assert.equal(baseRevisionOf('2'), undefined);
  assert.equal(baseRevisionOf(0), 0);
  assert.equal(acceptsWrite(3, 3, () => false), true);
  assert.equal(acceptsWrite(2, 3, () => true), false, 'une révision dépassée est refusée même plus récente en horloge');
  assert.equal(acceptsWrite(undefined, 3, () => true), true, 'un client sans révision garde la règle de l’horodatage');
});

test('deux machines, même compte : aucune saisie écrasée, la seconde fusionne puis envoie', async () => {
  const base: LessonsData = [{ type: 'chapter', title: 'Suites', _tempId: 'ch', sections: [{ name: 'Définition', _tempId: 's1', items: [] }] }] as LessonsData;
  const first = await push([{ lessonsData: base, updatedAt: '2026-10-01T08:00:00.000Z', baseRev: 0 }]);
  assert.equal(first.status, 200);
  assert.equal(first.body.classMeta.c1.rev, 1);
  assert.match(first.body.revision, /^[0-9a-f-]{36}$/, 'la révision du compte accompagne la réponse');

  // Les deux machines partent de la révision 1.
  const laptop = structuredClone(base) as any;
  laptop[0].sections[0].items.push({ type: 'exercice', title: 'Ex. 1 p. 12', _tempId: 'L' });
  const tablet = structuredClone(base) as any;
  tablet[0].sections.push({ name: 'Limites', _tempId: 's2', items: [] });

  const fromLaptop = await push([{ lessonsData: laptop, updatedAt: '2026-10-01T09:00:00.000Z', baseRev: 1 }]);
  assert.deepEqual([fromLaptop.body.acceptedClassIds, fromLaptop.body.classMeta.c1.rev], [['c1'], 2]);

  // La tablette a une horloge en avance : sans révision elle aurait écrasé l'ordinateur.
  const fromTablet = await push([{ lessonsData: tablet, updatedAt: '2026-10-01T10:00:00.000Z', baseRev: 1 }]);
  assert.equal(fromTablet.status, 200);
  assert.deepEqual(fromTablet.body.acceptedClassIds, []);
  assert.deepEqual(fromTablet.body.staleClassIds, ['c1'], 'refus explicite : fusion requise');
  const cloud = await call({ method: 'GET', query: { classId: 'c1' } });
  assert.equal(cloud.body.rev, 2);

  // La tablette fusionne (ancêtre = révision 1) puis renvoie sur la révision 2.
  const { merged, conflicts } = mergeNotebooks(base, tablet, cloud.body.lessonsData, 'local');
  assert.equal(conflicts, 0);
  const resent = await push([{ lessonsData: merged, updatedAt: '2026-10-01T10:00:01.000Z', baseRev: 2 }]);
  assert.deepEqual([resent.body.acceptedClassIds, resent.body.classMeta.c1.rev], [['c1'], 3]);
  const final = (await call({ method: 'GET', query: { classId: 'c1' } })).body.lessonsData;
  assert.equal(final[0].sections[0].items[0].title, 'Ex. 1 p. 12', 'la saisie de l’ordinateur est gardée');
  assert.equal(final[0].sections[1].name, 'Limites', 'celle de la tablette aussi');
});

test('un ancien client sans révision garde la règle de l’horodatage et fait avancer la révision', async () => {
  const older = await push([{ lessonsData: [], updatedAt: '2026-09-01T00:00:00.000Z' }]);
  assert.deepEqual([older.body.acceptedClassIds, older.body.staleClassIds], [[], []], 'copie plus ancienne : refusée sans marquer de fusion');
  const newer = await push([{ lessonsData: [], updatedAt: '2026-10-02T00:00:00.000Z' }]);
  assert.deepEqual([newer.body.acceptedClassIds, newer.body.classMeta.c1.rev], [['c1'], 4]);
});

test('réglages : révision comparée de même, vérification légère des autres appareils', async () => {
  const { body: before } = await call({ method: 'GET', query: { scope: 'revision' } });
  const settings = { establishmentName: 'Lycée' };
  const first = await push([], { settings, settingsUpdatedAt: '2026-10-03T00:00:00.000Z', settingsBaseRev: 0 });
  assert.deepEqual([first.body.settingsAccepted, first.body.settingsRev, first.body.settingsStale], [true, 1, false]);
  const { body: after } = await call({ method: 'GET', query: { scope: 'revision' } });
  assert.notEqual(after.revision, before.revision, 'toute écriture change la révision du compte');
  assert.equal(after.revision, first.body.revision);
  const stale = await push([], { settings: { establishmentName: 'Autre' }, settingsUpdatedAt: '2026-10-04T00:00:00.000Z', settingsBaseRev: 0 });
  assert.deepEqual([stale.body.settingsAccepted, stale.body.settingsStale, stale.body.settingsRev], [false, true, 1]);
  const pulled = await call({ method: 'GET' });
  assert.deepEqual([pulled.body.settingsRev, pulled.body.settings.establishmentName, pulled.body.revision], [1, 'Lycée', stale.body.revision]);
});
