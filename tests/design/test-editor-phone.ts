import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

// Cahier sur téléphone, mesuré sur Galaxy S25 (360 px) et iPhone 17 (402 px) :
// une base d'environ 12 px, une seule échelle, une barre haute compacte et des
// cibles tactiles de 44 px.
const read = (path: string) => readFileSync(path, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const block = (css: string, media: string) => {
  const start = css.indexOf(media);
  assert.ok(start >= 0, `bloc ${media}`);
  let depth = 0;
  for (let i = css.indexOf('{', start); i < css.length; i += 1) {
    if (css[i] === '{') depth += 1;
    else if (css[i] === '}' && --depth === 0) return css.slice(start, i + 1);
  }
  throw new Error(`bloc ${media} non fermé`);
};
const ladder = (css: string) => Object.fromEntries([...css.matchAll(/(--editor-fs-[a-z-]+):\s*calc\(var\(--editor-scale\)\s*\*\s*([0-9.]+)\)/g)].map(m => [m[1], m[2]]));

test('téléphone : la même échelle dans les deux blocs, base de 12 px', () => {
  const surface = read('src/styles/editor-surface.css');
  const narrow = block(surface, '@media (max-width: 767px)');
  const touch = block(surface, '@media (max-width: 639px) and (pointer: coarse)');
  for (const css of [narrow, touch]) {
    assert.match(css, /--editor-scale:\s*calc\(max\(0\.75rem, calc\(clamp\(0\.75rem, calc\(0\.72rem \+ 0\.15vmin\), 0\.8125rem\)/, 'base de 12 px');
  }
  assert.deepEqual(ladder(narrow), ladder(touch), 'aucune marche entre 640 et 767 px');
  assert.equal(ladder(touch)['--editor-fs-chapter'], '1.26', 'chapitre à 15 px');
  assert.ok(Number(ladder(touch)['--editor-fs-badge']) * 12 >= 9.5, 'badge lisible');
});

test('téléphone : lignes de contenu à l’échelle, interligne et rythme resserrés', () => {
  const reading = block(read('src/features/editor/editorReading.css'), '@media screen and (max-width: 767px)');
  assert.match(reading, /\.editor-type-item-title \{ font-size: max\(calc\(\.75rem \* var\(--app-text-density, 1\)\), var\(--editor-fs-item-title\)\); \}/);
  const atelier = block(read('src/features/editor/editorAtelier.css'), '@media screen and (max-width: 767px)');
  assert.match(atelier, /\.editor-lesson-row\.editor-table-content \{\s*font-size: max\(calc\(\.75rem \* var\(--app-text-density, 1\)\), var\(--editor-fs-item-title\)\);\s*line-height: 1\.5;/, 'le bloc de ligne n’impose plus 16 / 24 px');
  assert.match(atelier, /\.editor-section-letter \{ min-width: 1\.25rem; height: 1\.25rem;/, 'carré de section de 20 px');
  assert.match(atelier, /:has\(\.editor-type-section\) \{ padding-block-start: calc\(\.4rem \+ \.625rem\); \}/, 'air de section réduit');
  assert.match(atelier, /\.editor-type-chapter \{ margin-block: \.25rem; line-height: 1\.3; \}/, 'chapitre serré');
  const airy = read('src/features/editor/editorAiry.css');
  assert.match(airy, /\.editor-item-description \{ margin-block: \.375rem \.125rem; padding: \.5rem \.625rem; line-height: 1\.6; border-radius: 10px !important; \}/, 'cadre de description compact, rayon imbriqué');
});

test('téléphone : la pastille d’évaluation tient sur une ligne', () => {
  const phone = block(read('src/features/editor/editorRefinements.css'), '@media (max-width: 639px) {\n    .editor-reading-table[data-editor-table] .editor-assessment-pill');
  assert.match(phone, /max-width: 100% !important;/);
  assert.match(phone, /font-size: calc\(var\(--editor-scale\) \* 1\.04\) !important;/);
});

test('téléphone : barre haute compacte, cibles de 44 px', () => {
  const bar = block(read('src/features/editor/editorAtmosphere.css'), '@media screen and (max-width: 767px)');
  assert.match(bar, /\.editor-heading__title \{\s*font-size: calc\(\.9375rem \* var\(--app-text-density, 1\)\);\s*white-space: nowrap;\s*\}/, 'titre de 15 px sur une ligne');
  assert.match(bar, /\[data-editor-toolbar\] \{ min-height: 44px; padding-block: 0; \}/, 'rangée d’outils de 44 px');
  assert.match(bar, /\.editor-toolbar__history \{ padding: 0; \}/, 'annuler et rétablir sans marge qui gonfle la rangée');
  assert.match(bar, /\.editor-sync-label \{ font-size: \.75rem; \}/, 'libellé de synchronisation à 12 px');
  assert.match(read('src/features/editor/editor-save.css'), /\.editor-toolbar__action \{[^}]*44px/, 'boutons d’outils de 44 px');
});
