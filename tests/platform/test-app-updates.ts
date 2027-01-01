import assert from 'node:assert/strict';
import test from 'node:test';
import { buildVersion } from '../../scripts/vite/version-file';
import { createWebUpdateControl, readPublishedWebVersion, startAppUpdateChecks } from '../../src/platform/appUpdates';

function fixture(options: { published?: string | null; current?: string; fail?: boolean } = {}) {
  let online = true;
  let failing = options.fail === true;
  let action: (() => void) | undefined;
  let reloads = 0;
  const control = createWebUpdateControl({
    online: () => online,
    publishedVersion: async () => {
      if (failing) throw new Error('Network error');
      return options.published === undefined ? '2.0.0' : options.published;
    },
    currentVersion: () => options.current ?? '1.0.0',
    reload: () => { reloads += 1; },
    schedule: callback => { action = callback; return () => { action = undefined; }; },
  });
  return { control, offline: () => { online = false; }, recover: () => { failing = false; },
    activate: () => { action?.(); action = undefined; }, reloads: () => reloads };
}

test('mise à jour web : vérification dédupliquée, hors ligne explicite, jamais de faux « à jour » sans version publiée', async () => {
  const f = fixture();
  const first = f.control.check(); const second = f.control.check();
  assert.equal(first, second);
  await first; assert.equal(f.control.getSnapshot(), 'downloaded');
  f.offline(); await f.control.check(); assert.equal(f.control.getSnapshot(), 'offline');
  const unsupported = fixture({ published: null });
  await unsupported.control.check(); assert.equal(unsupported.control.getSnapshot(), 'unavailable');
});

test('mise à jour web : la version servie identique à la version compilée signifie « à jour »', async () => {
  const f = fixture({ published: '1.0.0', current: '1.0.0' });
  await f.control.check(); assert.equal(f.control.getSnapshot(), 'current');
});

test('mise à jour web : rechargement différé, annulable et déclenché une seule fois', async () => {
  const f = fixture();
  await f.control.check();
  f.control.apply(); f.control.apply(); assert.equal(f.control.getSnapshot(), 'pending');
  f.control.cancel(); assert.equal(f.control.getSnapshot(), 'downloaded');
  f.control.apply(); f.activate();
  assert.equal(f.reloads(), 1); assert.equal(f.control.getSnapshot(), 'applying');
});

test('mise à jour web : un échec de vérification peut être retenté', async () => {
  const f = fixture({ fail: true });
  await f.control.check(); assert.equal(f.control.getSnapshot(), 'error');
  f.recover(); await f.control.check(); assert.equal(f.control.getSnapshot(), 'downloaded');
});

test('mise à jour web : un réveil réseau ne remplace pas un rechargement déjà en attente', async () => {
  const f = fixture();
  await f.control.check(); f.control.apply();
  await f.control.check();
  assert.equal(f.control.getSnapshot(), 'pending');
  f.control.cancel();
  assert.equal(f.control.getSnapshot(), 'downloaded');
  f.activate(); assert.equal(f.reloads(), 0);
});

test('mise à jour web : une version détectée est appliquée au repos sans vérification permanente', async () => {
  let state: 'idle' | 'downloaded' | 'pending' = 'idle';
  let checks = 0;
  let applies = 0;
  const stop = startAppUpdateChecks({
    active: () => true,
    now: () => 0,
    subscribe: () => () => {},
  }, {
    check: async () => { checks++; state = 'downloaded'; },
    getSnapshot: () => state,
    apply: () => { applies++; state = 'pending'; },
  });
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(checks, 1);
  assert.equal(applies, 1);
  stop();
});

test('mise à jour web : le délai couvre un corps de réponse bloqué après les headers', async () => {
  const fetcher: typeof fetch = async (_input, options) => ({
    ok: true,
    json: () => new Promise((_resolve, reject) => {
      options!.signal!.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true });
    }),
  } as Response);
  await assert.rejects(readPublishedWebVersion(fetcher, 10), { name: 'AbortError' });
  assert.equal(await readPublishedWebVersion(async (_input, options) => {
    assert.equal(options?.cache, 'no-store');
    return Response.json({ version: '1.3.0+abc' });
  }), '1.3.0+abc');
});

test('mise à jour web : chaque publication a sa propre identité, même sans changer de numéro', async () => {
  const published = (sha: string) => buildVersion('1.3.0', { VERCEL_GIT_COMMIT_SHA: sha } as NodeJS.ProcessEnv);
  const first = published('1111111111111111'); const second = published('2222222222222222');
  assert.equal(first, '1.3.0+111111111111');
  assert.equal(first, published('1111111111111111'), 'republier le même commit ne recharge personne');
  const open = fixture({ current: first, published: second });
  await open.control.check(); assert.equal(open.control.getSnapshot(), 'downloaded');
  // Hors de la chaîne de publication, l'heure du build sert d'identité.
  assert.notEqual(buildVersion('1.3.0', {} as NodeJS.ProcessEnv, () => 1), buildVersion('1.3.0', {} as NodeJS.ProcessEnv, () => 2));
});
