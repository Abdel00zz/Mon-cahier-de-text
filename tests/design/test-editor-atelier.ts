import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const css = readFileSync('src/features/editor/editorAtelier.css', 'utf8');
const entry = readFileSync('src/features/editor/editorTable.css', 'utf8');

test('atelier : chargé avant l’atmosphère, le registre et le folio, à l’écran seulement, couleurs du thème', () => {
  assert.match(entry, /@import '\.\/editorColumns\.css';\s*@import '\.\/editorAtelier\.css';\s*@import '\.\/editorAtmosphere\.css';\s*@import '\.\/editorRegistre\.css';\s*@import '\.\/editorFolio\.css';\s*$/);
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
  assert.match(css, /\[data-session-cell\]\[data-session-row-divider\]:not\(\[class\*='border-b-primary'\], \[class\*='border-b-alert'\]\) \{ border-bottom-color: hsl\(var\(--foreground\) \/ \.1\); \}/, 'pointillés internes à peine visibles, filets d’état conservés');
  assert.match(css, /\[data-session-cell='content'\] > \.editor-row \{ background-color: transparent; \}/, 'lavis d’alerte porté par le groupe seul');
});

test('atelier : repères sculptés, notes en cartes, mouvement sobre', () => {
  assert.match(css, /\.editor-section-letter \{[^}]*min-width: 1\.75rem;[^}]*border-radius: 8px !important;[^}]*background: linear-gradient\(145deg,/);
  assert.match(css, /:is\(\.editor-type-subsection, \.editor-type-subsubsection\) > bdi \{[^}]*border-radius: 7px !important;[^}]*background: hsl\(var\(--card\)\) !important;/);
  assert.match(css, /:is\(\.editor-type-remark, \.editor-session-note\) \{[^}]*border-radius: 12px;[^}]*line-height: 1\.7;/);
  assert.match(css, /\.editor-toolbar__history \{[^}]*padding: 2px;[^}]*border-radius: 12px;/, 'annuler et rétablir regroupés (rayon intérieur 10 = 12 − 2)');
  for (const [, value] of css.matchAll(/transition: ([^;]+);/g)) {
    for (const part of value.split(/,(?![^(]*\))/)) {
      const ms = Number.parseInt(part.trim().split(/\s+/)[1], 10);
      assert.ok(ms >= 150 && ms <= 300, `durée hors 150–300 ms : ${part}`);
      assert.doesNotMatch(part, /1\.56|1\.4,/, `aucun rebond : ${part}`);
    }
  }
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
  assert.doesNotMatch(css, /@keyframes|animation:/);
});

test('atelier : rythme vertical et voix de la maquette', () => {
  const airy = readFileSync('src/features/editor/editorAiry.css', 'utf8');
  assert.match(airy, /\[data-row-content\] \{ padding-block: \.62rem; \}/, 'lignes à .62 rem');
  assert.match(css, /\.editor-type-item-title \{ line-height: 1\.55; \}/, 'interligne 1,55 du texte courant');
  assert.match(css, /\[data-row-content\]:has\(\.editor-type-section\) \{ padding-block-start: calc\(\.62rem \+ 1rem\); \}/, 'une section prend 1 rem d’air');
  assert.match(css, /\[data-row-content\]:has\(\.editor-type-section\)::before \{ inset-block-start: calc\(\.16rem \+ 1rem\); \}/, 'cet air reste hors de la pastille');
  assert.match(css, /html\[data-typography='atelier'\] \[data-editor-table\] \.editor-type-item-title \{\s*font-family: var\(--notebook-reading\);/, 'lignes dans la police du texte, Fraunces pour les titres');
});

test('atelier : poignée dévoilée au survol, rôles typographiques de la maquette', () => {
  assert.match(css, /--atelier-spring: cubic-bezier\(\.22, 1, \.36, 1\);/, 'courbe douce, sans rebond');
  assert.match(css, /\.editor-row-content--sortable > \.editor-reorder-handle \{[^}]*display: grid;[^}]*opacity: 0;[^}]*pointer-events: none;/, 'poignée cachée sans capter de clic');
  assert.match(css, /\.editor-row-content--sortable:hover > \.editor-reorder-handle,/, 'dévoilée au survol de la ligne');
  assert.match(css, /\[data-editor-sorting='true'\] \.editor-row-content--sortable:hover > \.editor-reorder-handle \{ opacity: 0; pointer-events: none; \}/, 'pendant un déplacement, seule la ligne déplacée garde sa poignée');
  assert.match(css, /html\[data-typography='atelier'\] \[data-editor-table\] :is\(\.editor-type-section, \.editor-type-subsection, \.editor-type-subsubsection\),[\s\S]*?font-family: var\(--notebook-reading\);/, 'sections en Plus Jakarta Sans');
  assert.match(css, /:is\(\.editor-type-chapter, \.editor-type-top, \.editor-type-evaluation\) :not\(\.katex, \.katex \*\) \{\s*letter-spacing: -\.02em;/, 'chapitres et pastilles en Fraunces serré');
  assert.match(css, /--atelier-body-ink: color-mix\(in srgb, hsl\(var\(--foreground\)\) 70%, hsl\(var\(--muted-foreground\)\)\);/, 'encre du texte plus douce que celle des titres');
});

test('atelier : touches artistiques — fleuron, cadres, reflet, onde de validation', () => {
  const refinements = readFileSync('src/features/editor/editorRefinements.css', 'utf8');
  const airy = readFileSync('src/features/editor/editorAiry.css', 'utf8');
  const selection = readFileSync('src/features/editor/editorSelection.css', 'utf8');
  assert.match(css, /\.editor-type-chapter::after \{[^}]*content: '';[^}]*radial-gradient\(circle, color-mix\(in srgb, currentColor 60%, transparent\)[^}]*pointer-events: none;/, 'fleuron sous le chapitre, dans son encre');
  assert.match(airy, /\.editor-item-description \{[^}]*border-radius: 12px !important;/, 'cadres arrondis des deux côtés');
  assert.doesNotMatch(airy + refinements, /\.editor-item-description\[dir='rtl'\]/, 'plus de cas RTL : le rayon est symétrique');
  assert.match(refinements, /\.editor-assessment-pill \{[\s\S]*?background:\s*linear-gradient\(180deg, hsl\(var\(--card\) \/ \.6\), hsl\(var\(--card\) \/ 0\) 58%\),/, 'reflet nacré des pastilles');
  assert.match(selection, /0 0 0 7px hsl\(var\(--success\) \/ 0\);\s*transition: [^;]*box-shadow 300ms var\(--row-check-spring\);/, 'onde verte à la validation, par transition');
});
