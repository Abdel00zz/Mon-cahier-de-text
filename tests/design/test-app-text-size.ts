import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

const read = (path: string) => readFileSync(path, 'utf8');

/** Les crans `sm/md/lg/xl` tels que déclarés par un objet littéral `{ sm: 0.94, … }`. */
const densities = (source: string) => Object.fromEntries(
  [...source.matchAll(/\b(sm|md|lg|xl):\s*([\d.]+)/g)].map(([, key, value]) => [key, Number(value)]),
);

test('Taille du texte : le script de démarrage pose les mêmes crans que le contrôleur de thème', () => {
  const theme = read('src/hooks/useTheme.ts');
  const scale = theme.slice(theme.indexOf('const TEXT_SIZE_SCALE'), theme.indexOf('};', theme.indexOf('const TEXT_SIZE_SCALE')));
  const html = read('index.html');
  const boot = html.slice(html.indexOf('var densities'), html.indexOf('\n', html.indexOf('var densities')));
  assert.deepEqual(densities(boot), densities(scale));
  assert.match(html, /setProperty\('--app-text-density'/, 'densité posée avant le premier rendu (aucun saut)');
});

test('Taille du texte : chaque cran agit sur tout le cahier, et l’aperçu montre la vraie proportion', () => {
  const tokens = read('src/features/editor/tableTokens.css');
  // Un seul multiplicateur, sans plancher qui absorberait le réglage.
  assert.match(tokens, /--editor-scale: calc\([^;]*\* var\(--app-text-density, 1\)\);/);
  assert.doesNotMatch(tokens, /--editor-(?:scale|fs-[a-z]+): (?:max|clamp)\(/);
  assert.match(read('src/features/editor/tablePage.css'), /\.editor-heading__title \{ font-size: calc\([\d.]+rem \* var\(--app-text-density, 1\)\);/, 'le titre du cahier suit le réglage');
  assert.match(read('src/features/settings/components/AppearanceTab.tsx'), /TEXT_SIZE_SCALE\[size\]/, 'l’aperçu des réglages utilise les mêmes crans');
});
