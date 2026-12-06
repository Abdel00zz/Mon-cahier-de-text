import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveNotifyAction } from '../../api/notify.js';

test('api/notify accepte les 5 actions canoniques', () => {
  assert.equal(resolveNotifyAction('config'), 'config');
  assert.equal(resolveNotifyAction('subscribe'), 'subscribe');
  assert.equal(resolveNotifyAction('unsubscribe'), 'unsubscribe');
  assert.equal(resolveNotifyAction('status'), 'status');
  assert.equal(resolveNotifyAction('test'), 'test');
});

test('api/notify conserve la rétrocompatibilité des anciens alias web* et native*', () => {
  assert.equal(resolveNotifyAction('webConfig'), 'config');
  assert.equal(resolveNotifyAction('webSubscribe'), 'subscribe');
  assert.equal(resolveNotifyAction('nativeSubscribe'), 'subscribe');
  assert.equal(resolveNotifyAction('webUnsubscribe'), 'unsubscribe');
  assert.equal(resolveNotifyAction('nativeUnsubscribe'), 'unsubscribe');
  assert.equal(resolveNotifyAction('webStatus'), 'status');
  assert.equal(resolveNotifyAction('nativeStatus'), 'status');
  assert.equal(resolveNotifyAction('webTest'), 'test');
  assert.equal(resolveNotifyAction('nativeTest'), 'test');
});

test('api/notify rejette les actions inconnues', () => {
  assert.equal(resolveNotifyAction('unknown'), null);
  assert.equal(resolveNotifyAction(undefined), null);
  assert.equal(resolveNotifyAction(''), null);
});
