import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const css = readFileSync('src/features/editor/editorAtelier.css', 'utf8');
const entry = readFileSync('src/features/editor/editorTable.css', 'utf8');

test('atelier : chargé en dernier, à l’écran seulement, couleurs du thème', () => {
  assert.match(entry, /@import '\.\/editorColumns\.css';\s*@import '\.\/editorAtelier\.css';\s*$/);
  assert.doesNotMatch(css.replace(/\/\*[\s\S]*?\*\//g, ''), /@media print|#[0-9a-f]{3,8}\b|rgba?\(\d|hsl\(\d/i, 'jetons uniquement, jamais sur le papier');
  // Blocs de premier niveau : chacun est une requête d'écran.
  const source = css.replace(/\/\*[\s\S]*?\*\//g, '');
  let depth = 0;
  let start = 0;
  for (let i = 0; i < source.length; i += 1) {
    if (source[i] === '{') {
      if (depth === 0) assert.match(source.slice(start, i).trim(), /^@media screen/, 'chaque bloc vise l’écran');
      depth += 1;
    } else if (source[i] === '}') {
      depth -= 1;
      if (depth === 0) start = i + 1;
    }
  }
});

test('atelier : pastille de ligne en pseudo-élément, sans décalage', () => {
  assert.match(css, /\[data-row-content\]::before \{[^}]*position: absolute;[^}]*inset: var\(--atelier-row-inset\);[^}]*z-index: -1;[^}]*border-radius: var\(--atelier-row-radius\);[^}]*pointer-events: none;/);
  assert.match(css, /--atelier-row-radius: 13px;/);
  assert.match(css, /isolation: isolate;/, 'la pastille reste sous le texte de sa ligne');
  assert.match(css, /\[data-session-cell\]\[data-session-row-divider\] \{ border-bottom-color: transparent; \}/, 'plus de pointillés internes');
  assert.match(css, /\[data-session-cell='content'\] > \.editor-row \{ background-color: transparent; \}/, 'lavis d’alerte porté par le groupe seul');
});

test('atelier : repères sculptés, notes en cartes, barre en verre, mouvement sobre', () => {
  assert.match(css, /\.editor-section-letter \{[^}]*min-width: 1\.75rem;[^}]*border-radius: 8px !important;[^}]*background: linear-gradient\(145deg,/);
  assert.match(css, /:is\(\.editor-type-subsection, \.editor-type-subsubsection\) > bdi \{[^}]*border-radius: 7px !important;[^}]*background: hsl\(var\(--card\)\) !important;/);
  assert.match(css, /:is\(\.editor-type-remark, \.editor-session-note\) \{[^}]*border-radius: 12px;[^}]*line-height: 1\.7;/);
  assert.match(css, /backdrop-filter: blur\(22px\) saturate\(145%\);/);
  assert.match(css, /\.editor-toolbar__history \{[^}]*padding: 2px;[^}]*border-radius: 12px;/, 'annuler et rétablir regroupés (rayon intérieur 10 = 12 − 2)');
  for (const [, value] of css.matchAll(/transition: ([^;]+);/g)) {
    for (const part of value.split(/,(?![^(]*\))/)) {
      const ms = Number.parseInt(part.trim().split(/\s+/)[1], 10);
      assert.ok(ms >= 150 && ms <= 300, `durée hors 150–300 ms : ${part}`);
    }
  }
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
  assert.doesNotMatch(css, /@keyframes|animation:/);
});

test('atelier : rythme vertical et voix de la maquette', () => {
  const airy = readFileSync('src/features/editor/editorAiry.css', 'utf8');
  assert.match(airy, /\[data-row-content\] \{ padding-block: \.62rem; \}/, 'lignes à .62 rem');
  assert.match(css, /\.editor-type-item-title \{ line-height: 1\.625; \}/, 'interligne « relaxed »');
  assert.match(css, /\[data-row-content\]:has\(\.editor-type-section\) \{ padding-block-start: calc\(\.62rem \+ 1rem\); \}/, 'une section prend 1 rem d’air');
  assert.match(css, /\[data-row-content\]:has\(\.editor-type-section\)::before \{ inset-block-start: calc\(\.16rem \+ 1rem\); \}/, 'cet air reste hors de la pastille');
  assert.match(css, /html\[data-typography='atelier'\] \[data-editor-table\] \.editor-type-item-title \{\s*font-family: var\(--notebook-reading\);/, 'lignes dans la police du texte, Fraunces pour les titres');
});
