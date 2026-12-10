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

test('colonnes : chargées en dernier ; chapitres sans cadre, pastilles d’épreuve sans icône', () => {
  const refinements = readFileSync('src/features/editor/editorRefinements.css', 'utf8');
  assert.match(entry, /@import '\.\/editorSelection\.css';\s*@import '\.\/editorColumns\.css';/);
  assert.doesNotMatch(css, /editor-type-chapter/, 'le titre de chapitre n’est pas mis en boîte');
  assert.doesNotMatch(renderer, /config\.icon|editor-assessment-icon/, 'aucune icône dans les pastilles');
  const pill = refinements.match(/\.editor-reading-table\[data-editor-table\] \.editor-assessment-pill \{[^}]*\}/)?.[0] ?? '';
  assert.match(pill, /border-radius: 9999px !important;/, 'capsule');
  assert.match(pill, /border: 1px solid color-mix\(in srgb, var\(--pill-tone\) 30%, transparent\) !important;/, 'filet fin à la teinte de la nature');
  assert.match(pill, /box-shadow: none;/, 'sans ombre');
});

test('colonne Date : « jj-mm-aaaa » sans boîte, ni point, ni compteur ; collante en séance longue', () => {
  const refinements = readFileSync('src/features/editor/editorRefinements.css', 'utf8');
  assert.match(cells, /\.join\('-'\)/, 'jour et mois en chiffres, séparés par un trait d’union');
  assert.match(cells, /\{date\.year && <>-<wbr \/><span className="editor-date-year">\{date\.year\}<\/span><\/>\}/, 'l’année ne passe à la ligne qu’au besoin');
  assert.match(cells, /title=\{date\.label\}/, 'la forme longue reste dans l’info-bulle');
  assert.doesNotMatch(cells, /editor-date-(?:month|weekday|meta)|weekday: 'short'|month: 'short'/, 'ni nom de jour ni nom de mois à l’écran');
  const stamp = refinements.match(/\.editor-reading-table \.editor-date-stamp \{[^}]*\}/)?.[0] ?? '';
  assert.doesNotMatch(stamp + css, /\.editor-date-stamp \{[^}]*(?:border:|border-radius|background:|box-shadow)/, 'aucune boîte autour de la date');
  assert.doesNotMatch(css, /::before|session-node|editor-session-count/, 'ni frise, ni point, ni compteur');
  for (const source of [row, group]) assert.doesNotMatch(source, /data-session-kind|sessionKind|editor\.sessionItems/);
  assert.match(css, /position: sticky;\s*top: var\(--column-sticky-top\);/);
  assert.match(css, /--column-sticky-top: calc\(var\(--editor-head-h, 112px\) \+ 8px\);/);
  assert.match(header, /useStickyHeadHeight\(headingRef\)/);
  for (const source of [row, group]) assert.doesNotMatch(source, /border-[tb]-(?:2|\[2px\])/, 'limites de séance à 1 px');
});

test('colonnes Contenu et Remarques : bandeau, badges alignés, « + Note » au survol', () => {
  assert.match(css, /\.editor-kind-badge \{\s*display: inline-table;\s*width: 4\.6rem;/, 'largeur minimale malgré le !important en couche');
  assert.match(css, /\.editor-lesson-row \.katex \{ font-size: 1\.08em; \}/);
  assert.match(css, /content: attr\(data-add-label\);/);
  assert.match(cells, /data-add-label=\{editable && !isMergedCell && !value && !sessionAnnotation \? t\('editor\.addNote'\) : undefined\}/);
  assert.match(group, /data-add-label=\{remarkIsEmpty && onOpenRemark \? t\('editor\.addNote'\) : undefined\}/);
  assert.doesNotMatch(css, /@keyframes|animation:/);
});
