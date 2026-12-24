// Replaced with a content hash and a complete resource list during the web build.
const BUILD_ID = 'development';
const BUILD_ASSETS = [];
const SHELL_CACHE = `cahier-shell-${BUILD_ID}`;
const RUNTIME_CACHE = 'cahier-runtime-v2';
const ACTIVE_CACHES = [SHELL_CACHE, RUNTIME_CACHE];

const PRECACHE_URLS = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/manifest-ar.webmanifest',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/icon-maskable-512.png',
  '/icons/apple-touch-icon-180.png',
  '/icons/favicon-32.png',
  '/icons/favicon-16.png',
  '/vacances-jourferie.json',
  '/official-student-events.json',
  ...BUILD_ASSETS,
];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    // A partial download must never replace a working offline version.
    try {
      const cache = await caches.open(SHELL_CACHE);
      await cache.addAll([...new Set(PRECACHE_URLS)]);
    } catch (error) {
      await caches.delete(SHELL_CACHE);
      throw error;
    }
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    try {
      const keys = await caches.keys();
      // Retain the previous shell for tabs still running its hashed chunks.
      const oldShells = keys.filter(key => key.startsWith('cahier-shell-') && key !== SHELL_CACHE);
      const keepPrevious = oldShells.at(-1);
      await Promise.all(keys.filter(key => key.startsWith('cahier-')
        && !ACTIVE_CACHES.includes(key) && key !== keepPrevious).map(key => caches.delete(key)));
    } catch {
      // Ignore storage cleanup errors in restricted browsing modes.
    }
    await self.clients.claim();
  })());
});

/* ── Web Push et pastille ──────────────────────────────────────────────────
   La liaison compte ↔ abonnement est gardée dans un petit cache hors du
   préfixe « cahier- » (le nettoyage d'activation ne la touche pas). Un push
   qui ne porte pas la liaison courante (autre compte, appareil désinscrit)
   n'affiche rien. */
const PUSH_META_CACHE = 'cdt-push-meta-v1';
const PUSH_BINDING_URL = '/__cdt/push-binding';

async function readPushBinding() {
  try {
    const response = await (await caches.open(PUSH_META_CACHE)).match(PUSH_BINDING_URL);
    return response ? (await response.text()) : '';
  } catch { return ''; }
}

async function writePushBinding(binding) {
  try {
    const cache = await caches.open(PUSH_META_CACHE);
    if (binding) await cache.put(PUSH_BINDING_URL, new Response(binding));
    else await cache.delete(PUSH_BINDING_URL);
  } catch { /* Stockage restreint : le push s'affichera sans contrôle de liaison. */ }
}

async function applyBadge(count) {
  const target = self.navigator;
  try {
    if (count > 0 && target && typeof target.setAppBadge === 'function') await target.setAppBadge(Math.min(count, 99));
    else if (target && typeof target.clearAppBadge === 'function') await target.clearAppBadge();
  } catch { /* API Badging absente : la notification reste le signal. */ }
}

/* Messages lus dans l'application : leur annonce quitte aussi le volet du téléphone. */
async function closeInboxNotifications() {
  try {
    const shown = await self.registration.getNotifications({ tag: 'cahier-inbox' });
    shown.forEach(notification => notification.close());
  } catch { /* Volet inaccessible : le système garde la main. */ }
}

self.addEventListener('message', event => {
  const data = event.data;
  if (!data || typeof data.type !== 'string') return;
  if (data.type === 'SKIP_WAITING') {
    void self.skipWaiting();
  } else if (data.type === 'INBOX_BADGE') {
    const count = Number(data.count) || 0;
    event.waitUntil(Promise.all([applyBadge(count), count ? undefined : closeInboxNotifications()]));
  } else if (data.type === 'CLEAR_INBOX_BADGE') {
    event.waitUntil(Promise.all([applyBadge(0), closeInboxNotifications()]));
  } else if (data.type === 'PUSH_BINDING') {
    event.waitUntil(writePushBinding(typeof data.binding === 'string' ? data.binding.slice(0, 100) : ''));
  }
});

/* Rappel de séance : l'étiquette est celle du rappel local, les deux ne font donc qu'une ligne. */
const SESSION_TAG = /^cdt-session-(?:end|missing)-\d{4}-\d{2}-\d{2}-\d{1,4}$/;

async function showSessionReminder(payload, options) {
  if (payload.kind === 'missing-date') {
    // « Il reste 5 minutes » n'a plus de sens une fois la séance finie.
    const shown = await self.registration.getNotifications().catch(() => []);
    shown.filter(item => item.tag.startsWith('cdt-session-end-')).forEach(item => item.close());
  }
  // Cahier à l'écran : le message y est déjà affiché. Le push doit rester visible
  // (sinon le navigateur retire l'abonnement) : il passe sans son et se retire.
  const windows = await self.clients.matchAll({ type: 'window' });
  const open = windows.some(client => client.visibilityState === 'visible');
  await self.registration.showNotification(String(payload.title).slice(0, 72), { ...options, ...(open ? { silent: true } : {}) });
  if (!open) return;
  const shown = await self.registration.getNotifications({ tag: options.tag });
  shown.forEach(item => item.close());
}

self.addEventListener('push', event => {
  let payload = null;
  try { payload = event.data ? event.data.json() : null; } catch { payload = null; }
  if (!payload || typeof payload.title !== 'string') return;
  event.waitUntil((async () => {
    const binding = await readPushBinding();
    if (binding && payload.binding !== binding) return;
    const count = Number(payload.badgeCount) || 0;
    if (payload.kind === 'admin') await applyBadge(count);
    const rtl = payload.locale === 'ar';
    const session = typeof payload.tag === 'string' && SESSION_TAG.test(payload.tag);
    const options = {
      body: typeof payload.body === 'string' ? payload.body.slice(0, 180) : '',
      tag: session ? payload.tag : payload.kind === 'admin' ? 'cahier-inbox' : 'cahier-test',
      renotify: payload.kind === 'admin',
      icon: '/icons/icon-192.png',
      badge: '/icons/notification-badge-96.png',
      lang: payload.locale === 'en' ? 'en' : rtl ? 'ar' : 'fr',
      dir: rtl ? 'rtl' : 'ltr',
      timestamp: Number(payload.timestamp) || Date.now(),
      // La cible est validée au toucher.
      data: { url: session ? payload.url : '/#/', kind: payload.kind },
    };
    if (session) await showSessionReminder(payload, options);
    else await self.registration.showNotification(String(payload.title).slice(0, 72), options);
  })());
});

/* Abonnement renouvelé par le navigateur : la page se réinscrit à sa
   prochaine ouverture (elle seule détient la session du compte). */
self.addEventListener('pushsubscriptionchange', event => {
  event.waitUntil(writePushBinding(''));
});

function isCacheableStaticPath(pathname) {
  return (
    pathname.startsWith('/assets/') ||
    pathname.startsWith('/fonts/') ||
    /\.(?:ttf|otf)$/i.test(pathname) ||
    pathname.startsWith('/icons/') ||
    pathname.startsWith('/contenus/') ||
    pathname.startsWith('/guide/') ||
    pathname === '/manifest.webmanifest' ||
    pathname === '/manifest-ar.webmanifest' ||
    pathname.startsWith('/calendrier_scolaire_maroc_')
  );
}

/* Une réponse réseau qui traîne ne doit pas retarder l’ouverture du cahier :
   au-delà du délai, la coque en cache prend le relais. Certains contextes
   (tests, navigateurs anciens) n’exposent ni AbortController ni setTimeout :
   la requête simple suffit alors. */
function fetchShell(request, timeoutMs) {
  if (typeof AbortController !== 'function' || typeof setTimeout !== 'function') {
    return Promise.resolve().then(() => fetch(request)).catch(() => null);
  }
  return new Promise(resolve => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      controller.abort();
      resolve(null);
    }, timeoutMs);
    fetch(request, { signal: controller.signal })
      .then(response => {
        clearTimeout(timer);
        resolve(response);
      })
      .catch(() => {
        clearTimeout(timer);
        resolve(null);
      });
  });
}

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET') return;
  if (request.cache === 'no-store') return;

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/') || url.pathname === '/version.json') return;

  // Réseau d’abord pour la coque : une version déployée doit être vue au
  // premier chargement en ligne — sinon une PWA installée reste des semaines
  // sur une coque et des morceaux JS périmés. Le cache ne sert qu’en secours
  // (hors ligne ou réseau qui traîne), et il n’est jamais réécrit ici : la
  // coque en cache reste cohérente avec les fichiers précachés du worker.
  if (request.mode === 'navigate' && (url.pathname === '/' || url.pathname === '/index.html')) {
    event.respondWith((async () => {
      const shell = await caches.open(SHELL_CACHE);
      const cached = await shell.match('/index.html') || await shell.match('/');
      let fresh = null;
      try {
        fresh = await fetchShell(request, 4000);
      } catch {
        fresh = null;
      }
      if (fresh && fresh.ok && fresh.type === 'basic') return fresh;
      return cached || fresh || Response.error();
    })());
    return;
  }

  // Static assets & offline curricula: Stale-while-revalidate
  if (isCacheableStaticPath(url.pathname)) {
    const result = (async () => {
      let cached;
      try {
        const currentShell = await caches.open(SHELL_CACHE);
        const bundled = await currentShell.match(request);
        if (bundled) return { response: bundled };
        cached = await caches.match(request);
      } catch { /* Storage may be unavailable or full in private browsing. */ }

      const network = fetch(request).catch(() => null);
      const refresh = network.then(async response => {
        if (!response || !response.ok || response.type !== 'basic') return;
        try {
          const cache = await caches.open(RUNTIME_CACHE);
          await cache.put(request, response.clone());
        } catch { /* A quota error must not discard a successful response. */ }
      });
      return { response: cached || await network || Response.error(), refresh };
    })();
    event.respondWith(result.then(value => value.response));
    // A cached response can finish before revalidation; keep the worker alive.
    event.waitUntil(result.then(value => value.refresh).catch(() => {}));
  }
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  if (event.action === 'dismiss') return;
  const requested = event.notification.data && event.notification.data.url;
  const targetUrl = typeof requested === 'string' && requested.length <= 400
    && /^\/#\/(?:classe\/[^/?#]+|parametres|)$/.test(requested) ? requested : '/#/';
  event.waitUntil((async () => {
    const windowClients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const target = new URL(targetUrl, self.location.origin).href;
    const candidates = windowClients.filter(client => {
      try {
        const url = new URL(client.url);
        return url.origin === self.location.origin && (url.pathname === '/' || url.pathname === '/index.html');
      } catch { return false; }
    }).sort((a, b) => Number(b.url === target) - Number(a.url === target)
      || Number(b.focused) - Number(a.focused)
      || Number(b.visibilityState === 'visible') - Number(a.visibilityState === 'visible'));
    for (const client of candidates) {
      try {
        await client.focus();
        if (client.url !== target) client.postMessage({ type: 'NOTIFICATION_CLICK', url: targetUrl });
        return;
      } catch { /* A closed window must not block another window or a new one. */ }
    }
    if (self.clients.openWindow) {
      await self.clients.openWindow(targetUrl);
    }
  })());
});
