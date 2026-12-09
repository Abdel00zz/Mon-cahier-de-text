import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
const pathOf = (path: string) => fileURLToPath(new URL(`../../${path}`, import.meta.url));
const exists = (path: string) => existsSync(pathOf(path));

/* L'administration est une interface WEB à part, publiée sur Vercel à /admin. */

test('l’administration est publiée sur le web, à /admin.html', () => {
  assert.ok(exists('admin.html'), 'entrée HTML admin à la racine du projet');
  assert.match(read('admin.html'), /\/src\/admin\/index\.tsx/, 'l’entrée admin monte son propre bundle');
  const vercel = JSON.parse(read('vercel.json')) as { rewrites?: Array<{ source: string; destination: string }> };
  assert.ok(
    vercel.rewrites?.some(rule => rule.source === '/admin' && rule.destination === '/admin.html'),
    '/admin mène bien à admin.html',
  );
});
