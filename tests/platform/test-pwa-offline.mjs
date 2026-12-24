import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

function worker(fail = false, options = {}) {
  const listeners = new Map();
  const stores = new Map();
  let skipped = false;
  const cacheApi = {
    async open(name) {
      if (!stores.has(name)) stores.set(name, new Map());
      const values = stores.get(name);
      return {
        async addAll(urls) {
          for (const url of urls) {
            if (fail && url === '/assets/editor.js') throw new Error('offline');
            values.set(url, `cached:${url}`);
          }
        },
        async match(request) {
          const value = values.get(typeof request === 'string' ? request : new URL(request.url).pathname);
          // Comme le vrai Cache API : chaque lecture rend une réponse neuve.
          return value instanceof Response ? value.clone() : value;
        },
        async put(request, response) {
          if (options.quotaFailure) throw new Error('quota');
          values.set(typeof request === 'string' ? request : new URL(request.url).pathname, response);
        },
        async delete(request) { return values.delete(request); },
      };
    },
    async delete(name) { return stores.delete(name); },
    async keys() { return [...stores.keys()]; },
    async match(request) {
      for (const name of stores.keys()) {
        const response = await (await this.open(name)).match(request);
        if (response) return response;
      }
    },
  };
  const self = { location: { origin: 'https://app.test' }, addEventListener: (name, fn) => listeners.set(name, fn),
    skipWaiting: async () => { skipped = true; }, clients: { claim: async () => {}, ...options.clients },
    registration: options.registration, navigator: options.navigator };
  const source = readFileSync('public/sw.js', 'utf8').replace('const BUILD_ASSETS = [];', "const BUILD_ASSETS = ['/assets/editor.js', '/fonts/ibm-plex-sans-arabic-400.woff2'];");
  runInNewContext(source, { self, caches: cacheApi, URL, Response, fetch: options.fetch ?? (async () => { throw new Error('offline'); }), Set });
  const install = () => { let result; listeners.get('install')({ waitUntil: promise => { result = promise; } }); return result; };
  let pending = Promise.resolve();
  const request = (url, mode = 'cors') => {
    let result;
    listeners.get('fetch')({ request: { method: 'GET', cache: 'default', url: `https://app.test${url}`, mode }, respondWith: promise => { result = promise; }, waitUntil: promise => { pending = promise; } });
    return result;
  };
  const click = (url, action = '') => {
    let result = Promise.resolve();
    listeners.get('notificationclick')({ action, notification: { data: { url }, close() {} }, waitUntil: promise => { result = promise; } });
    return result;
  };
  const extendable = (name, fields) => {
    let result = Promise.resolve();
    listeners.get(name)({ ...fields, waitUntil: promise => { result = promise; } });
    return result;
  };
  const push = payload => extendable('push', { data: payload === undefined ? null : { json: () => (typeof payload === 'string' ? JSON.parse(payload) : payload) } });
  const message = data => extendable('message', { data });
  return { install, request, click, push, message, stores, pending: () => pending, skipped: () => skipped };
}

test('offline shell and editor are available after installation without a network', async () => {
  const sw = worker();
  await sw.install();
  assert.equal(sw.skipped(), true);
  assert.equal(await sw.request('/', 'navigate'), 'cached:/index.html');
  assert.equal(await sw.request('/assets/editor.js'), 'cached:/assets/editor.js');
  assert.equal(await sw.request('/fonts/ibm-plex-sans-arabic-400.woff2'), 'cached:/fonts/ibm-plex-sans-arabic-400.woff2');
});

test('la navigation préfère la version en ligne et retombe sur la coque en cache', async () => {
  const fresh = { ok: true, type: 'basic' };
  const online = worker(false, { fetch: async () => fresh });
  await online.install();
  assert.equal(await online.request('/', 'navigate'), fresh, 'une coque périmée ne masque plus un nouveau build');

  const offline = worker();
  await offline.install();
  assert.equal(await offline.request('/', 'navigate'), 'cached:/index.html', 'hors ligne, la coque en cache reste servie');
});

test('incomplete download does not activate or retain a partial shell', async () => {
  const sw = worker(true);
  await assert.rejects(sw.install());
  assert.equal(sw.skipped(), false);
  assert.equal(sw.stores.size, 0);
});

test('a full cache never discards a successful network response', async () => {
  const response = { ok: true, type: 'basic', clone() { return this; } };
  const sw = worker(false, { quotaFailure: true, fetch: async () => response });
  assert.equal(await sw.request('/contenus/new.json'), response);
  await sw.pending();
});

test('cached resources respond immediately while revalidation remains alive', async () => {
  let resolveNetwork;
  const network = new Promise(resolve => { resolveNetwork = resolve; });
  const sw = worker(false, { fetch: () => network });
  sw.stores.set('cahier-runtime-v2', new Map([['/contenus/course.json', 'old']]));
  assert.equal(await sw.request('/contenus/course.json'), 'old');
  let finished = false;
  const pending = sw.pending().then(() => { finished = true; });
  await Promise.resolve();
  assert.equal(finished, false);
  const response = { ok: true, type: 'basic', clone() { return this; } };
  resolveNetwork(response);
  await pending;
  assert.equal(sw.stores.get('cahier-runtime-v2').get('/contenus/course.json'), response);
});

test('notification clicks reuse the notebook window, not admin, and reject external URLs', async () => {
  const calls = [];
  const client = url => ({ url, focused: false, visibilityState: 'visible',
    focus: async () => { calls.push(`focus:${url}`); }, postMessage: message => { calls.push(message.url); } });
  const admin = client('https://app.test/admin.html');
  const teacher = client('https://app.test/#/');
  const sw = worker(false, { clients: { matchAll: async () => [admin, teacher], openWindow: async url => calls.push(url) } });
  await sw.click('/#/classe/a');
  assert.deepEqual(calls, ['focus:https://app.test/#/', '/#/classe/a']);
  calls.length = 0;
  await sw.click('https://example.test/');
  assert.deepEqual(calls, ['focus:https://app.test/#/']);
  calls.length = 0;
  await sw.click('/#/classe/a', 'dismiss');
  assert.deepEqual(calls, []);
});

test('Web Push : notification visible, liaison du compte vérifiée, pastille mise à jour', async () => {
  const shown = [];
  const badges = [];
  const sw = worker(false, {
    registration: { showNotification: async (title, options) => { shown.push({ title, ...options }); } },
    navigator: { setAppBadge: async count => { badges.push(count); }, clearAppBadge: async () => { badges.push(0); } },
  });
  await sw.message({ type: 'PUSH_BINDING', binding: 'binding-a' });
  await sw.push({ kind: 'admin', binding: 'binding-a', locale: 'ar', title: 'رسائل الإدارة', body: 'لديك رسالة', badgeCount: 3, timestamp: 5 });
  assert.equal(shown.length, 1);
  assert.equal(shown[0].tag, 'cahier-inbox');
  assert.equal(shown[0].dir, 'rtl');
  assert.equal(shown[0].data.url, '/#/');
  assert.equal(shown[0].badge, '/icons/notification-badge-96.png');
  assert.deepEqual(badges, [3]);

  await sw.push({ kind: 'admin', binding: 'binding-other', locale: 'fr', title: 'Autre compte', badgeCount: 1 });
  assert.equal(shown.length, 1, 'un push d’un autre compte n’est pas affiché');

  await sw.push({ kind: 'test', binding: 'binding-a', locale: 'fr', title: 'Test', body: 'ok' });
  assert.equal(shown[1].tag, 'cahier-test');
  assert.deepEqual(badges, [3], 'un test ne touche pas la pastille');

  await assert.doesNotReject(sw.push({ kind: 'admin' }));
  await sw.push();
  assert.equal(shown.length, 2, 'une charge illisible n’affiche rien');

  await sw.message({ type: 'CLEAR_INBOX_BADGE' });
  assert.deepEqual(badges, [3, 0]);
  await sw.message({ type: 'PUSH_BINDING', binding: '' });
  await sw.push({ kind: 'admin', binding: 'binding-z', locale: 'en', title: 'Inbox', badgeCount: 2 });
  assert.equal(shown.length, 3, 'sans liaison enregistrée (désinscription locale), le message reste visible');
});


test('rappel de séance : même ligne que le rappel local, cible du cahier, discret si le cahier est à l’écran', async () => {
  const shown = [], closed = [];
  let visible = false;
  const tray = [{ tag: 'cdt-session-end-2026-09-14-960' }, { tag: 'cahier-inbox' }];
  const sw = worker(false, {
    registration: {
      showNotification: async (title, options) => { shown.push({ title, ...options }); },
      getNotifications: async ({ tag } = {}) => [...tray, ...shown].filter(item => !tag || item.tag === tag)
        .map(item => ({ tag: item.tag, close: () => closed.push(item.tag) })),
    },
    navigator: { setAppBadge: async () => assert.fail('la pastille ne compte que les messages'), clearAppBadge: async () => {} },
    clients: { matchAll: async () => [{ visibilityState: visible ? 'visible' : 'hidden' }] },
  });
  const push = (kind, tag, url = '/#/classe/a') => sw.push({ kind, tag, url, locale: 'fr', title: 'Rappel', body: 'x', badgeCount: 0 });
  await push('session-reminder', 'cdt-session-end-2026-09-14-960');
  assert.deepEqual([shown[0].tag, shown[0].data.url, shown[0].renotify, shown[0].silent, closed.length], ['cdt-session-end-2026-09-14-960', '/#/classe/a', false, undefined, 0]);
  await push('missing-date', 'cdt-session-missing-2026-09-14-960');
  assert.ok(closed.length > 0 && closed.every(tag => tag === 'cdt-session-end-2026-09-14-960'), 'la fin de séance quitte le volet, pas les messages');
  visible = true; closed.length = 0;
  await push('session-reminder', 'cdt-session-end-2026-09-14-1080');
  assert.equal(shown[2].silent, true);
  assert.deepEqual(closed, ['cdt-session-end-2026-09-14-1080']);
  await push('session-reminder', 'étiquette-inconnue');
  assert.deepEqual([shown[3].tag, shown[3].data.url], ['cahier-test', '/#/']);
});
