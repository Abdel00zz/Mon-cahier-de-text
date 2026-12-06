import test from 'node:test';
import assert from 'node:assert/strict';
import { assistantPushOffset } from '../../src/features/assistant/assistantPlacement';

test('assistantPushOffset pushes down when popover is rendered below or bottom', () => {
  assert.equal(assistantPushOffset(360, 200, 'bottom'), 172);
  assert.equal(assistantPushOffset(360, 200, 'below'), 172);
});

test('assistantPushOffset clamps to zero when popover does not overlap flow', () => {
  assert.equal(assistantPushOffset(120, 200, 'bottom'), 0);
  assert.equal(assistantPushOffset(188, 200, 'bottom'), 0);
});

test('assistantPushOffset returns zero when popover opens above', () => {
  assert.equal(assistantPushOffset(360, 200, 'top'), 0);
  assert.equal(assistantPushOffset(360, 200, 'above'), 0);
});
