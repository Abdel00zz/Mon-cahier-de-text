import assert from 'node:assert/strict';
import test from 'node:test';
import { isNetworkOnline, subscribeNetworkStatus } from '../../src/platform/networkStatus';

test('réseau : navigator.onLine fait foi, en l’absence de navigateur on suppose en ligne', context => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const browser = { onLine: true };
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: browser });
  context.after(() => { if (original) Object.defineProperty(globalThis, 'navigator', original); else Reflect.deleteProperty(globalThis, 'navigator'); });
  assert.equal(isNetworkOnline(), true);
  browser.onLine = false; assert.equal(isNetworkOnline(), false);
  Reflect.deleteProperty(globalThis, 'navigator');
  assert.equal(isNetworkOnline(), true);
});

test('réseau : online/offline réveillent l’abonné, la désinscription les retire', context => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const target = new EventTarget();
  Object.defineProperty(globalThis, 'window', { configurable: true, value: target });
  context.after(() => { if (original) Object.defineProperty(globalThis, 'window', original); else Reflect.deleteProperty(globalThis, 'window'); });
  let calls = 0;
  const stop = subscribeNetworkStatus(() => { calls++; });
  target.dispatchEvent(new Event('offline')); target.dispatchEvent(new Event('online'));
  stop();
  target.dispatchEvent(new Event('online'));
  assert.equal(calls, 2);
});
