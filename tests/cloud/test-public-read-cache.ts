import assert from 'node:assert/strict';
import test from 'node:test';
import type { ApiRequest, ApiResponse } from '../../api/_lib/http';
import calendar from '../../api/calendar';
import officialEvents from '../../api/official-events';

/** Réponse enregistrée : code et dernier en-tête de cache posé avant l'envoi. */
async function call(handler: typeof calendar, method: string) {
  let status = 0;
  let cache = '';
  const res = {
    setHeader: (name: string, value: string) => { if (name === 'Cache-Control') cache = value; },
    status: (code: number) => { status = code; return res; },
    json: () => undefined,
    end: () => undefined,
  } as unknown as ApiResponse;
  await handler({ method, headers: {}, query: {} } as unknown as ApiRequest, res);
  return { status, cache };
}

for (const [name, handler] of [['calendrier', calendar], ['bulletin officiel', officialEvents]] as const) {
  test(`${name} : une erreur n’est jamais gardée en cache`, async () => {
    const refused = await call(handler, 'POST');
    assert.deepEqual(refused, { status: 405, cache: 'no-store' });
    // Sans base configurée, la lecture échoue ou rend la version embarquée : seule la réussite se partage.
    const read = await call(handler, 'GET');
    assert.equal(read.cache, read.status === 200 ? 'public, max-age=60, stale-while-revalidate=300' : 'no-store', `code ${read.status}`);
  });
}
