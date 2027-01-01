import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { replayOnConflict } from '../../api/_lib/atomicWrite';
import { HttpError } from '../../api/_lib/http';

const conflict = () => new HttpError(409, 'Données modifiées pendant la sauvegarde.', 'WRITE_CONFLICT');

test('deux écritures croisées : la seconde est rejouée, sans conflit à l’écran', async () => {
  let runs = 0;
  assert.equal(await replayOnConflict(async () => { runs += 1; if (runs < 3) throw conflict(); return 'écrit'; }), 'écrit');
  assert.equal(runs, 3);
});

test('un conflit qui dure finit par être dit, et un vrai refus n’est jamais rejoué', async () => {
  let runs = 0;
  await assert.rejects(replayOnConflict(async () => { runs += 1; throw conflict(); }), { code: 'WRITE_CONFLICT' });
  assert.equal(runs, 3);
  runs = 0;
  await assert.rejects(replayOnConflict(async () => { runs += 1; throw new HttpError(409, 'Liste modifiée par une autre session.'); }), { message: /autre session/ });
  assert.equal(runs, 1, 'une version dépassée demande l’avis de la personne');
});

test('synchronisation : la lecture du cloud dépend du compte, pas de l’objet profil', () => {
  const source = readFileSync('src/state/SyncContext.tsx', 'utf8');
  assert.match(source, /\[authStatus, owner, schedulePush, reportSyncFailure\]/);
  assert.match(source, /if \(inFlight\) setSyncStatus\('idle'\)/, 'une lecture annulée ne laisse pas « en cours » affiché');
  assert.match(source, /failure\.code === 'WRITE_CONFLICT' \? 'pending'/);
});
