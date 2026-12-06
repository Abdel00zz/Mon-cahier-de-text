import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const ROOT = path.resolve(import.meta.dirname, '../..');
const routesDoc = fs.readFileSync(path.join(ROOT, 'docs/routes.md'), 'utf8');

const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('docs/routes.md couvre toutes les routes enseignant de src/app/navigation/appRoutes.ts', () => {
  const src = read('src/app/navigation/appRoutes.ts');
  const hashes = [...src.matchAll(/['"`](#\/[^'"`${]*)['"`]/g)].map(m => m[1]);
  assert.ok(hashes.length >= 3, 'Hashes enseignant introuvables');
  for (const hash of hashes) {
    assert.ok(routesDoc.includes(hash), `Route enseignant absente de docs/routes.md : ${hash}`);
  }
  assert.ok(routesDoc.includes('#/classe/:id'), 'Route #/classe/:id absente de docs/routes.md');
});

test('docs/routes.md couvre tous les segments admin de src/admin/route.ts', () => {
  const src = read('src/admin/route.ts');
  const segmentsBlock = src.match(/const SEGMENTS = \{([\s\S]*?)\} as const;/)?.[1] ?? '';
  const segments = [...segmentsBlock.matchAll(/:\s*'([^']+)'/g)].map(m => m[1]);
  assert.ok(segments.length >= 6, 'Segments admin introuvables');
  for (const seg of segments) {
    assert.ok(routesDoc.includes(`#/${seg}`), `Segment admin absent de docs/routes.md : #/${seg}`);
  }
});

test('docs/routes.md couvre tous les points d’entrée et actions de api/*.ts', () => {
  const apiDir = path.join(ROOT, 'api');
  const endpoints = fs.readdirSync(apiDir)
    .filter(name => name.endsWith('.ts'))
    .map(name => `/api/${name.replace(/\.ts$/, '')}`);
  assert.ok(endpoints.length >= 7, 'Points d’entrée API introuvables');
  for (const endpoint of endpoints) {
    assert.ok(routesDoc.includes(endpoint), `Endpoint absent de docs/routes.md : ${endpoint}`);
  }

  // Actions /api/auth
  const authSrc = read('api/auth.ts');
  for (const m of authSrc.matchAll(/(?:action ===|case)\s*'([a-zA-Z0-9-]+)'/g)) {
    assert.ok(routesDoc.includes(`\`${m[1]}\``), `Action /api/auth absente de docs/routes.md : ${m[1]}`);
  }

  // Actions /api/messages
  const msgSrc = read('api/messages.ts');
  for (const m of msgSrc.matchAll(/body\.action === '([a-zA-Z0-9-]+)'/g)) {
    assert.ok(routesDoc.includes(`\`${m[1]}\``), `Action /api/messages absente de docs/routes.md : ${m[1]}`);
  }

  // Actions /api/admin (writes + reads + login/logout)
  const adminSrc = read('api/admin.ts');
  const writesBlock = adminSrc.match(/const ADMIN_WRITES[\s\S]*?=\s*\{([\s\S]*?)\};/)?.[1] ?? '';
  for (const m of writesBlock.matchAll(/^\s*([a-zA-Z0-9]+)\s*:/gm)) {
    assert.ok(routesDoc.includes(`\`${m[1]}\``), `Action POST /api/admin absente de docs/routes.md : ${m[1]}`);
  }
  for (const m of adminSrc.matchAll(/action === '([a-zA-Z0-9]+)'/g)) {
    assert.ok(routesDoc.includes(`\`${m[1]}\``), `Action /api/admin absente de docs/routes.md : ${m[1]}`);
  }

  // Actions /api/notify
  const notifySrc = read('api/notify.ts');
  for (const m of notifySrc.matchAll(/(?:action ===|case)\s*'([a-zA-Z0-9]+)'/g)) {
    assert.ok(routesDoc.includes(`\`${m[1]}\``), `Action /api/notify absente de docs/routes.md : ${m[1]}`);
  }
});
