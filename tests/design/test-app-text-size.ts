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

test('Taille du texte : chaque cran agit sur le cahier, le plancher de lisibilité ne l’absorbe plus', () => {
  const surface = read('src/styles/editor-surface.css');
  const scales = [...surface.matchAll(/--editor-scale:\s*([^;]+);/g)].map(match => match[1]);
  assert.ok(scales.length >= 4, 'échelles écran, tablette, tactile et téléphone');
  for (const value of scales) {
    // La densité multiplie le résultat du plancher, jamais l'inverse.
    assert.match(value, /^calc\(max\(.+\) \* var\(--app-text-density, 1\)\)$/, value);
  }
  const reading = read('src/features/editor/editorReading.css');
  assert.match(reading, /editor-type-item-title \{ font-size: max\(calc\(\.875rem \* var\(--app-text-density, 1\)\)/, 'le plancher des titres d’éléments suit le réglage');
  assert.match(reading, /calc\(\.75rem \* var\(--app-text-density, 1\)\)/, 'les en-têtes de colonnes suivent le réglage');
  // Sur téléphone, le plancher descend à 12 px et suit lui aussi le réglage.
  const phone = reading.slice(reading.indexOf('@media screen and (max-width: 767px)'));
  assert.match(phone, /\.editor-reading-table \.editor-type-item-title \{ font-size: max\(calc\(\.75rem \* var\(--app-text-density, 1\)\), var\(--editor-fs-item-title\)\); \}/, 'plancher du téléphone à 12 px');
  assert.match(read('src/features/editor/header.css'), /var\(--app-text-density, 1\)/, 'le titre du cahier suit le réglage');
});
