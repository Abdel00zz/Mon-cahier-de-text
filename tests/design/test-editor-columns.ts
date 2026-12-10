import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const css = readFileSync('src/features/editor/editorColumns.css', 'utf8');
const entry = readFileSync('src/features/editor/editorTable.css', 'utf8');
const row = readFileSync('src/features/editor/TableRow.tsx', 'utf8');
const group = readFileSync('src/features/editor/SessionGroupRow.tsx', 'utf8');
const cells = readFileSync('src/features/editor/tableRowCells.tsx', 'utf8');
const header = readFileSync('src/features/editor/Header.tsx', 'utf8');
const renderer = readFileSync('src/features/editor/ContentRenderer.tsx', 'utf8');

test('colonnes : chargées en dernier, l’icône de nature jamais sur le papier', () => {
  assert.match(entry, /@import '\.\/editorSelection\.css';\s*@import '\.\/editorColumns\.css';/);
  assert.match(css, /^\.editor-assessment-icon \{ display: none; \}/m, 'masquée hors du tableau à l’écran (aperçu et impression)');
  assert.match(renderer, /<config\.icon className="editor-assessment-icon" \/>/);
});

test('colonne Date : frise continue, nœud de nature, tuile collante', () => {
  assert.match(css, /\.editor-table-grid:not\(\[data-editor-table-header\] \*\)::before \{[^}]*grid-column: 1 \/ 2;[^}]*inset-block: 0 -1px;[^}]*background: var\(--airy-rule\);/);
  assert.match(css, /\.evaluation-tone \{\s*--session-node: var\(--tone\);/);
  assert.match(css, /position: sticky;\s*top: var\(--column-sticky-top\);/);
  assert.match(css, /--column-sticky-top: calc\(var\(--editor-head-h, 112px\) \+ 8px\);/);
  assert.match(header, /useStickyHeadHeight\(headingRef\)/);
  for (const source of [row, group]) {
    assert.match(source, /data-session-kind=\{kind\}/);
    assert.match(source, /data-tone=\{kindTone\}/);
    assert.doesNotMatch(source, /border-[tb]-(?:2|\[2px\])/, 'limites de séance à 1 px');
  }
  assert.match(group, /t\('editor\.sessionItems', \{ count: items\.length \}\)/);
});

test('colonnes Contenu et Remarques : bandeau, badges alignés, « + Note » au survol', () => {
  assert.match(css, /\.editor-type-chapter \{[^}]*border-radius: 12px;[^}]*linear-gradient/);
  assert.match(css, /\.editor-kind-badge \{\s*display: inline-table;\s*width: 4\.6rem;/, 'largeur minimale malgré le !important en couche');
  assert.match(css, /\.editor-lesson-row \.katex \{ font-size: 1\.08em; \}/);
  assert.match(css, /content: attr\(data-add-label\);/);
  assert.match(cells, /data-add-label=\{editable && !isMergedCell && !value && !sessionAnnotation \? t\('editor\.addNote'\) : undefined\}/);
  assert.match(group, /data-add-label=\{remarkIsEmpty && onOpenRemark \? t\('editor\.addNote'\) : undefined\}/);
  assert.doesNotMatch(css, /@keyframes|animation:/);
});
