import assert from 'node:assert/strict';
import test from 'node:test';
import { SESSION_KIND_TONE, sessionKind } from '../../src/features/editor/sessionKind';

test('nature de séance : cours, devoir, concours, correction', () => {
  assert.equal(sessionKind(['item', 'section', 'chapter']), 'course');
  assert.equal(sessionKind([]), 'course');
  assert.equal(sessionKind(['item', 'controle_continu']), 'assessment');
  assert.equal(sessionKind(['evaluation_diagnostic']), 'assessment');
  assert.equal(sessionKind(['olympiade']), 'contest');
  assert.equal(sessionKind(['concours', 'item']), 'contest');
  assert.equal(sessionKind(['item', 'correction_controle_continu', 'controle_continu']), 'correction');
});

test('nature de séance : teintes de la palette partagée, le cours garde le primaire', () => {
  assert.deepEqual(SESSION_KIND_TONE, { course: undefined, assessment: 'blue', contest: 'amber', correction: 'slate' });
});
