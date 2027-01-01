import assert from 'node:assert/strict';
import test from 'node:test';
import React, { Suspense } from 'react';
import { renderToReadableStream, renderToString } from 'react-dom/server';
import type { Plugin } from 'vite';
import { startupPreload } from '../../scripts/vite/startup-preload';
import { firstScreen, Dashboard, Editor } from '../../src/app/screens';
import { instantLazy } from '../../src/lib/instantLazy';

const Page = ({ name }: { name: string }) => React.createElement('p', null, `Bonjour ${name}`);
const shown = (Screen: React.ComponentType<{ name: string }>) => renderToString(
  React.createElement(Suspense, { fallback: 'attente' }, React.createElement(Screen, { name: 'Salma' })));

test('un écran préparé est rendu aussitôt, sans écran d’attente', async () => {
  let loads = 0;
  const Screen = instantLazy(async () => { loads += 1; return Page; });
  await Promise.all([Screen.preload(), Screen.preload()]);
  assert.equal(loads, 1, 'un seul téléchargement');
  const html = shown(Screen);
  assert.match(html, /Bonjour Salma/);
  assert.doesNotMatch(html, /attente/);
});

test('un écran non préparé se charge à l’ouverture', async () => {
  const Screen = instantLazy(async () => Page);
  const stream = await renderToReadableStream(React.createElement(Suspense, { fallback: 'attente' }, React.createElement(Screen, { name: 'Salma' })));
  await stream.allReady;
  assert.match(await new Response(stream).text(), /Bonjour Salma/);
});

test('un préchargement manqué est retenté, jamais mémorisé', async () => {
  let online = false;
  const Screen = instantLazy(async () => { if (!online) throw new Error('hors ligne'); return Page; });
  await assert.rejects(Screen.preload(), /hors ligne/);
  online = true;
  await Screen.preload();
  assert.match(shown(Screen), /Bonjour Salma/);
});

test('le premier écran préparé est celui que l’adresse annonce', () => {
  assert.equal(firstScreen('#/classe/c1'), Editor);
  for (const hash of ['', '#/', '#/aide', '#/parametres']) assert.equal(firstScreen(hash), Dashboard);
});

test('la page annonce le tableau de bord et ses dépendances, sans répéter ce qu’elle charge déjà', () => {
  const chunk = (fileName: string, imports: string[] = [], facadeModuleId: string | null = null, css: string[] = []) =>
    [fileName, { type: 'chunk', fileName, imports, facadeModuleId, viteMetadata: { importedCss: new Set(css) } }] as const;
  const bundle = Object.fromEntries([
    chunk('assets/main.js', ['assets/react.js'], '/app/index.html'), chunk('assets/react.js'),
    chunk('assets/Dashboard.js', ['assets/react.js', 'assets/modal.js'], '/app/src/features/dashboard/Dashboard.tsx', ['assets/Dashboard.css']),
    chunk('assets/modal.js', ['assets/Dashboard.js']), chunk('assets/Editor.js', [], '/app/src/features/editor/Editor.tsx'),
  ]);
  const hook = (entry: string) => (startupPreload('index.html', entry) as Plugin & { transformIndexHtml: { handler: (html: string, context: object) => { attrs: { href: string; rel: string } }[] | undefined } }).transformIndexHtml.handler;
  const html = '<script src="/assets/main.js"></script><link rel="modulepreload" href="/assets/react.js">';
  const entry = '/src/features/dashboard/Dashboard.tsx';
  assert.deepEqual(hook(entry)(html, { bundle, filename: '/app/index.html' })?.map(tag => [tag.attrs.rel, tag.attrs.href]), [
    ['modulepreload', '/assets/Dashboard.js'], ['modulepreload', '/assets/modal.js'], ['preload', '/assets/Dashboard.css'],
  ]);
  assert.equal(hook(entry)(html, { bundle, filename: '/app/admin.html' }), undefined, 'la direction ne charge pas l’écran des enseignants');
  assert.throws(() => hook('/src/absent.tsx')(html, { bundle, filename: '/app/index.html' }), /introuvable/);
});
