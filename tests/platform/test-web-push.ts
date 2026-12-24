import assert from 'node:assert/strict';
import test from 'node:test';
import { sendWebPush, sendWithRetry, validPushEndpoint, validPushKeys, webPushConfigured, webPushPublicKey } from '../../api/_lib/webPush.js';
import { inboxPushText } from '../../src/domain/notifications/inboxPushText';

const KEYS = { p256dh: 'B'.repeat(87), auth: 'a'.repeat(22) };

test('Web Push : seuls les points d’arrivée https sans identifiants ni fragment sont acceptés', () => {
  assert.equal(validPushEndpoint('https://fcm.googleapis.com/fcm/send/abc'), true);
  assert.equal(validPushEndpoint('https://web.push.apple.com/QF'), true);
  for (const bad of ['http://push.test/a', 'https://u:p@push.test/a', 'https://push.test/a#x', 'javascript:alert(1)', 42, `https://push.test/${'a'.repeat(1000)}`]) {
    assert.equal(validPushEndpoint(bad), false, String(bad).slice(0, 40));
  }
  assert.equal(validPushKeys(KEYS), true);
  assert.equal(validPushKeys({ p256dh: 'short', auth: KEYS.auth }), false);
  assert.equal(validPushKeys({ p256dh: KEYS.p256dh }), false);
  assert.equal(validPushKeys(null), false);
});

test('Web Push : sans paire VAPID valide, rien n’est envoyé ni exposé', async () => {
  const before = { ...process.env };
  try {
    delete process.env.WEB_PUSH_PUBLIC_KEY; delete process.env.WEB_PUSH_PRIVATE_KEY;
    assert.equal(webPushConfigured(), false);
    assert.equal(webPushPublicKey(), null);
    process.env.WEB_PUSH_PUBLIC_KEY = 'B'.repeat(87); process.env.WEB_PUSH_PRIVATE_KEY = 'k'.repeat(43);
    process.env.WEB_PUSH_SUBJECT = 'ftp://example.test';
    assert.equal(webPushConfigured(), false, 'le sujet doit être mailto: ou https');
    process.env.WEB_PUSH_SUBJECT = 'mailto:direction@example.test';
    assert.equal(webPushConfigured(), true);
    assert.equal(webPushPublicKey(), 'B'.repeat(87));
    const device = { token: 'https://push.test/a', binding: 'b', locale: 'fr' as const, web: KEYS };
    // Un navigateur révoque les abonnements qui reçoivent des push silencieux.
    assert.deepEqual(await sendWebPush(device as never, { kind: 'badge-sync', badgeCount: 0, timestamp: 1 }), { sent: false, expired: false });
    assert.deepEqual(await sendWebPush({ ...device, web: undefined } as never, { kind: 'admin', badgeCount: 1, timestamp: 1 }), { sent: false, expired: false });
  } finally {
    for (const key of ['WEB_PUSH_PUBLIC_KEY', 'WEB_PUSH_PRIVATE_KEY', 'WEB_PUSH_SUBJECT']) {
      if (before[key] === undefined) delete process.env[key]; else process.env[key] = before[key];
    }
  }
});

test('Web Push : un seul nouvel essai quand le service est occupé, aucun quand il refuse', async () => {
  const run = async (codes: Array<number | null>) => {
    let calls = 0;
    const result = await sendWithRetry(async () => {
      const code = codes[calls++];
      if (code) throw Object.assign(new Error(String(code)), { statusCode: code });
    }, 0).then(() => 'envoyé', (error: { statusCode?: number }) => error.statusCode);
    return [result, calls];
  };
  assert.deepEqual(await run([null]), ['envoyé', 1]);
  assert.deepEqual(await run([503, null]), ['envoyé', 2]);
  assert.deepEqual(await run([429, 429]), [429, 2]);
  assert.deepEqual(await run([410]), [410, 1]);
  assert.deepEqual(await run([403]), [403, 1]);
});

test('Web Push : textes composés par le serveur dans la langue de l’appareil', () => {
  assert.match(inboxPushText('fr', 'admin', 1).body, /1 message non lu/);
  assert.match(inboxPushText('fr', 'admin', 3).body, /3 messages non lus/);
  assert.match(inboxPushText('en', 'admin', 2).body, /2 unread messages/);
  assert.match(inboxPushText('ar', 'admin', 2).body, /رسالتان/);
  assert.equal(inboxPushText('ar', 'test').title, 'اختبار الإشعارات');
  assert.equal(inboxPushText('fr', 'admin', 0).body, inboxPushText('fr', 'admin', 1).body, 'au moins un message');
});
