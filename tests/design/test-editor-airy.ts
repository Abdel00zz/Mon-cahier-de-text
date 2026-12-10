import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import postcss from 'postcss';

const css = readFileSync('src/features/editor/editorAiry.css', 'utf8');
const table = readFileSync('src/features/editor/MainTable.tsx', 'utf8');
const entry = readFileSync('src/features/editor/editorTable.css', 'utf8');

test('tableau aéré : chargé après les finitions, à l’écran seulement', () => {
  assert.match(table, /import '\.\/editorTable\.css';/, 'une seule entrée de styles pour le tableau');
  assert.match(entry, /@import '\.\/editorReading\.css';\s*@import '\.\/editorRefinements\.css';\s*@import '\.\/editorAiry\.css';/, 'aération chargée en dernier');
  const root = postcss.parse(css);
  root.each(node => {
    assert.equal(node.type === 'comment' || (node.type === 'atrule' && node.name === 'media' && /^screen\b/.test(node.params)), true, 'rien hors de @media screen : le papier garde son dessin');
  });
});

test('tableau aéré : filets continus entre les lignes virtualisées', () => {
  assert.match(css, /\.editor-table-grid::after \{[^}]*position: absolute;[^}]*grid-column: 2 \/ 3;[^}]*inset-block: 0 -1px;[^}]*border-inline: 1px solid var\(--airy-rule\);[^}]*pointer-events: none;/,
    'les deux filets tracés une fois par ligne, prolongés d’un pixel');
  assert.match(css, /--airy-rule: color-mix\(in srgb, hsl\(var\(--foreground\)\) 8%, hsl\(var\(--card\)\)\);/, 'filet d’encre pâle et opaque : aucun point plus sombre au recouvrement');
  assert.match(css, /:not\(\[class\*='border-e-alert'\]\):not\(\[class\*='border-e-primary'\]\) \{\s*border-inline-end-color: transparent;/, 'les filets d’alerte et de sélection restent visibles');
});

test('tableau aéré : feuille posée, en-tête discret, cadres qui respirent', () => {
  assert.match(css, /border-radius: var\(--airy-radius\);/);
  assert.match(css, /\[data-editor-table-header\] \{\s*background: transparent;/, 'en-tête sans aplat');
  assert.match(css, /--reading-cell-inset: 1\.5rem;/, 'marge intérieure du contenu sur grand écran');
  assert.match(css, /\.editor-item-description \{[^}]*padding: \.75rem 1rem;[^}]*line-height: 1\.75;/, 'cadres aérés');
  assert.doesNotMatch(css, /#[0-9a-f]{3,8}\b|rgb\(\d|hsl\(\d/i, 'couleurs du thème uniquement');
  assert.doesNotMatch(css, /@keyframes|animation:/, 'aucune animation ajoutée');
});

test('barre d’outils soudée au tableau : sans espace, arrondie en haut seulement', () => {
  const save = readFileSync('src/features/editor/editor-save.css', 'utf8');
  assert.match(css, /\.editor-toolbar-row \{[^}]*border-radius: var\(--airy-radius\) var\(--airy-radius\) 0 0;/, 'barre arrondie en haut');
  assert.match(css, /\.editor-sticky-head:has\(\.editor-toolbar-row\) \+ main \{\s*padding-block-start: 0;/, 'aucun espace entre barre et tableau');
  assert.match(css, /:has\(\.editor-toolbar-row\) \+ main \.editor-reading-table\[data-editor-table\] \{[^}]*border-top-width: 0 !important;[^}]*border-radius: 0 0 var\(--airy-radius\) var\(--airy-radius\);/, 'tableau arrondi en bas, filet partagé avec la barre');
  assert.match(css, /overflow: clip;/, 'clip plutôt que hidden : les éléments collants restent possibles');
  const tools = save.match(/\.editor-toolbar__tools \{[^}]*\}/)?.[0] ?? '';
  assert.doesNotMatch(tools, /--editor-copper/, 'icônes neutres par défaut');
  assert.doesNotMatch(save, /\.editor-sync-status[^{]*\{[^}]*text-decoration: underline/, 'statut sans soulignement');
  assert.doesNotMatch(save, /translateY\(-\.22rem\)/, 'point de statut centré');
});
