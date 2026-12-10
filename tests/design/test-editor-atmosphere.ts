import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const css = readFileSync('src/features/editor/editorAtmosphere.css', 'utf8');
const code = css.replace(/\/\*[\s\S]*?\*\//g, '');
const save = readFileSync('src/features/editor/editor-save.css', 'utf8');
const control = readFileSync('src/features/editor/EditorSaveControl.tsx', 'utf8');

test('atmosphère : écran seulement, couleurs du thème, fond immobile', () => {
  let depth = 0;
  let start = 0;
  for (let i = 0; i < code.length; i += 1) {
    if (code[i] === '{') {
      if (depth === 0) assert.match(code.slice(start, i).trim(), /^@media screen/, 'chaque bloc vise l’écran');
      depth += 1;
    } else if (code[i] === '}') {
      depth -= 1;
      if (depth === 0) start = i + 1;
    }
  }
  assert.doesNotMatch(code, /#[0-9a-f]{3,8}\b|rgba?\(\d|hsl\(\d/i, 'jetons uniquement');
  assert.doesNotMatch(code, /@keyframes|animation: (?!none)/, 'aucun fond animé');
  assert.match(code, /\[data-editor-root\]::after \{[^}]*opacity: \.022;[^}]*feTurbulence/, 'grain de papier à peine perceptible');
  assert.match(code, /\[data-editor-root\] \{[^}]*isolation: isolate;[^}]*overflow-x: clip;/, 'fond sous le contenu, vitre coupée sans défilement latéral');
});

test('atmosphère : barre haute en verre sur toute la largeur, tableau en carte', () => {
  assert.match(code, /\.editor-sticky-head::before \{[^}]*inset-inline: -100vw;[^}]*border-bottom: 1px solid var\(--atmo-hairline\);[^}]*backdrop-filter: blur\(12px\) saturate\(150%\);/, 'verre dépoli d’un bord à l’autre, filet d’un pixel');
  assert.match(code, /\[data-editor-root\] \.editor-sticky-head \{[^}]*background: transparent;[^}]*animation: none;/, 'plus d’élévation au défilement');
  assert.match(code, /\[data-editor-root\] \.editor-toolbar-row \{[^}]*border: 0;[^}]*background: transparent;/, 'les outils se posent sur la vitre');
  assert.match(code, /\.editor-sticky-head \+ main \{ padding-block-start: clamp\(/, 'le tableau se détache de la barre');
  assert.match(code, /--airy-radius: var\(--atmo-card-radius\);/);
  assert.match(code, /--atmo-card-radius: 24px;/);
  assert.match(code, /\[data-editor-table-header\] \{[^}]*position: absolute;[^}]*clip-path: inset\(50%\);/, 'intitulés gardés pour les lecteurs d’écran');
});

test('atmosphère : grille 118 | texte | 230-250 et page de 1 360 px', () => {
  assert.match(code, /@media screen and \(min-width: 1024px\) \{\s*\[data-editor-root\] \[data-editor-table\] \{\s*--cdt-table-cols: 118px minmax\(0, 1fr\) clamp\(230px, 18vw, 250px\);/);
  assert.match(code, /--cdt-table-cols: 98px minmax\(0, 1fr\) clamp\(170px, 21vw, 215px\);/, 'tablette');
  assert.match(code, /\.editor-sticky-head \{[^}]*display: flex;[^}]*padding-inline: max\(0px, calc\(\(100% - 1360px\) \/ 2\)\);/, 'classe et outils sur une ligne, alignés sur la page');
  assert.match(code, /\[data-editor-root\] main \{[^}]*max-width: 1360px;[^}]*margin-inline: auto;/);
  assert.match(code, /\.editor-title-editable \{[^}]*max-width: none;[^}]*text-overflow: ellipsis;/, 'nom de classe sur une ligne');
});

test('synchronisation : flèches qui tournent, puis coche verte', () => {
  assert.match(control, /import \{ Check, RefreshCw \} from 'lucide-react';/);
  assert.match(control, /\{tone === 'green' \? <Check \/> : <RefreshCw \/>\}/);
  assert.doesNotMatch(control, /editor-sync-dot/, 'l’icône remplace le point');
  assert.match(save, /:is\(\.editor-sync-status\[data-cloud-state='syncing'\], \.editor-sync-status\[data-save-state='saving'\]\) \.editor-sync-icon \.lucide \{\s*animation: editor-sync-spin 1\.1s linear infinite;/);
  assert.match(save, /\[data-sync-tone='green'\] \.editor-sync-icon \{\s*animation: editor-sync-check 260ms cubic-bezier\(\.22, 1, \.36, 1\) both;/);
  assert.match(save, /@media \(prefers-reduced-motion: no-preference\) \{\s*\/\*[^*]*\*\/\s*\.editor-sync-icon \.lucide/, 'mouvement seulement sans réduction des animations');
});
