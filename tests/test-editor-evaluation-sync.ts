import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

/* Le correctif tableau → évaluations remplace des tables entières : il doit
   être calculé sur la configuration courante, jamais sur une copie capturée
   avant une modification faite dans la feuille ou reçue du cloud. */
test('la projection différée lit la configuration à l’exécution, avec une échéance bornée', () => {
  const source = readFileSync('src/features/editor/Editor.tsx', 'utf8');
  const start = source.indexOf('const capturedLessons = lessonsDataRef.current;');
  assert.ok(start > 0);
  const block = source.slice(start, source.indexOf('evaluationsBaseline.current = capturedLessons;', start));
  const idle = block.indexOf('scheduleIdle(() => {');
  assert.ok(idle > 0, 'projection différée');
  assert.ok(block.indexOf('evaluationContext.current', idle) > idle, 'configuration lue dans le rappel, pas avant');
  assert.ok(!block.slice(0, idle).includes('evaluationContext.current'), 'aucune capture anticipée');
  assert.match(block, /requestIdleCallback\(cb, \{ timeout: \d+ \}\)/, 'échéance bornée');
});
