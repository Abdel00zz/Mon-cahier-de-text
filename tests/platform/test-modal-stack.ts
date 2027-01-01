import assert from 'node:assert/strict';
import test from 'node:test';
import { acquireModalLayer, isModalOpen, subscribeModalStack } from '../../src/platform/modalStack';

test('nested and sibling confirmations place their scrim above the previous surface', () => {
  const parent = acquireModalLayer();
  const child = acquireModalLayer();
  const confirmation = acquireModalLayer();
  assert.ok(100 + child.layer * 20 > 110 + parent.layer * 20);
  assert.ok(100 + confirmation.layer * 20 > 110 + child.layer * 20);
  child.release(); // Closing out of order must not recycle a still active layer.
  const next = acquireModalLayer();
  assert.ok(next.layer > confirmation.layer);
  parent.release(); confirmation.release(); next.release();
  const reopened = acquireModalLayer();
  assert.equal(reopened.layer, 0);
  reopened.release(); reopened.release();
});

test('les notifications savent quand une fenêtre s’ouvre et se ferme', () => {
  const seen: boolean[] = [];
  const stop = subscribeModalStack(() => seen.push(isModalOpen()));
  const first = acquireModalLayer(), second = acquireModalLayer();
  first.release(); first.release(); second.release();
  assert.deepEqual(seen, [true, true, true, false], 'une fermeture répétée ne dit rien de plus');
  stop();
  acquireModalLayer().release();
  assert.equal(seen.length, 4);
});
