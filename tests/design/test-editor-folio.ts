import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const folioEntry = readFileSync('src/features/editor/editorFolio.css', 'utf8');
const css = [
  folioEntry,
  readFileSync('src/features/editor/editorFolioSurface.css', 'utf8'),
  readFileSync('src/features/editor/editorFolioElements.css', 'utf8'),
  readFileSync('src/features/editor/editorFolioBadges.css', 'utf8'),
  readFileSync('src/features/editor/editorFolioLayout.css', 'utf8'),
].join('\n');
const badgeTsx = readFileSync('src/features/editor/ContentKindBadge.tsx', 'utf8');
const remarksTsx = readFileSync('src/features/editor/RemarkEntries.tsx', 'utf8');
const code = css.replace(/\/\*[\s\S]*?\*\//g, '');
const entry = readFileSync('src/features/editor/editorTable.css', 'utf8');
const table = readFileSync('src/features/editor/MainTable.tsx', 'utf8');
const spotlight = readFileSync('src/features/editor/useSheetSpotlight.ts', 'utf8');
const surface = readFileSync('src/styles/editor-surface.css', 'utf8');
const selection = readFileSync('src/features/editor/editorSelection.css', 'utf8');
const reading = readFileSync('src/features/editor/editorReading.css', 'utf8');
const reorder = readFileSync('src/features/editor/editorRowReorder.css', 'utf8');
const katex = readFileSync('src/lib/config/katex.ts', 'utf8');

test('folio : chargé en dernier, écran seulement, jetons oklab sans couleur en dur', () => {
  assert.match(entry, /@import '\.\/editorRegistre\.css';\s*@import '\.\/editorFolio\.css';\s*$/);
  assert.match(code, /@property --folio-pill-angle \{/);
  assert.doesNotMatch(code, /\[data-row-content\]::after/, 'aucune ligne verticale sur les rangées au survol ou au focus');
  assert.doesNotMatch(code, /@media print|#[0-9a-f]{3,8}\b|rgba?\(\s*\d|hsla?\(\s*\d/i, 'jetons uniquement, jamais en dur ni sur papier');
  assert.match(code, /color-mix\(in oklab,/, 'interpolation perceptuelle oklab (Modern Web Guidance)');
  assert.doesNotMatch(code, /color-mix\(in oklch,/, 'évite in oklch sur les neutres');
});

test('folio : règle unique 26 px / 6 px, grille 28-52-76 et alignement sur un axe', () => {
  assert.match(code, /--folio-r: 6px;/);
  assert.match(code, /--folio-ctl: 26px;/);
  assert.match(code, /--folio-i0: 28px;/);
  assert.match(code, /--folio-i1: 52px;/);
  assert.match(code, /--folio-i2: 76px;/);
  assert.match(code, /--folio-axis-top: calc\(var\(--folio-session-pad\) \+ var\(--folio-row-pad\)\);/);
  assert.doesNotMatch(code, /:has\(\.editor-date-stamp\)::after/, 'aucun point sur le filet vertical de la date');
  assert.match(code, /\.editor-reading-table \[data-row-content\]:has\(\.editor-type-section\) \{\s*padding-block: 16px;/, 'titres de section équilibrés haut/bas');
  assert.match(code, /\.editor-reading-table \[data-row-content\]:has\(\.editor-type-subsection\) \{\s*padding-block: 14px;/, 'titres de sous-section équilibrés haut/bas');
  assert.match(code, /border-bottom: 1\.5px solid var\(--folio-line\);\s*background: var\(--folio-paper-2\);\s*-webkit-backdrop-filter: none;\s*backdrop-filter: none;/, 'bandeau haut harmonisé, sans flou lourd');
  assert.match(code, /\.editor-table-grid::after \{\s*border-inline: 1\.5px solid var\(--folio-line\);/, 'traits de structure 1,5 px pleins');
});

test('folio : feuille papier avec @container, grain, lueur pointeur rAF et frise dorée', () => {
  assert.match(code, /container: editor-sheet \/ inline-size;/);
  assert.match(code, /@container editor-sheet \(inline-size <= 820px\)/);
  assert.match(code, /feTurbulence/, 'grain papier subtil sur la feuille');
  assert.match(code, /--sheet-mx.*--sheet-my/, 'lueur pointeur sur la feuille');
  assert.match(spotlight, /requestAnimationFrame/, 'lueur pointeur cadencée sur rAF');
  assert.match(spotlight, /pointermove/, 'suivi pointeur passif');
  assert.match(table, /useSheetSpotlight/, 'lueur pointeur reliée à MainTable');
  assert.match(code, /--folio-engrave:/, 'gravure douce dans le papier pour les cadres de contenu et remarques');
  assert.match(code, /\.editor-type-section > span,/, 'la taille 22 px vise le titre seul, jamais le repère A/B/C');
  assert.match(code, /bdi\.editor-section-letter \{[\s\S]*?font-size: 12\.5px !important;/, 'repères A/B/C verrouillés à 12,5 px dans leur carré 26 × 26 px');
  assert.match(code, /\.editor-type-chapter::after \{\s*content: none;\s*display: none;/, 'aucun trait sous le titre de chapitre');
  assert.match(code, /\.editor-kind-badge\s*\{[\s\S]*?min-width: 4\.8em !important;/, 'largeur uniforme serrée, en em : elle suit le profil d’écran');
  assert.match(code, /\.editor-kind-badge\s*\{[\s\S]*?height: 1\.56em;/, 'hauteur fine et serrée proportionnelle au texte du badge');
  assert.match(code, /\.editor-kind-badge\s*\{[\s\S]*?padding-inline: \.24em !important;/, 'marges gauche/droite réduites dans les badges');
  assert.doesNotMatch(code, /\.editor-kind-badge::before/, 'aucun trait vertical gras à gauche du badge');
  assert.match(code, /\.editor-badge-rect \{\s*stroke: none !important;\s*stroke-width: 0 !important;/, 'aucun contour sur les badges SVG');
  assert.match(code, /--editor-scale: calc\([^\n;]*\* \.95\);/, 'échelle globale du tableau réduite de 5 % sur tous les axes');
  assert.match(code, /\.editor-kind-badge\s*\{[\s\S]*?border: 0 !important;[\s\S]*?border-radius: 0 !important;/, 'badges strictement sans contour ni arrondi');
  assert.match(code, /bdi\.editor-section-letter \{[\s\S]*?border: 0 !important;/, 'repères A/B/C sans contour');
  assert.match(code, /:is\(\.editor-type-subsection, \.editor-type-subsubsection\) > bdi\[dir\] \{[\s\S]*?border: 0 !important;/, 'repères 1/2/3 et i/ii sans contour');
  assert.match(code, /\.editor-date-stamp \{[\s\S]*?border: 0 !important;/, 'étiquettes Date sans contour');
  assert.match(code, /text-box: trim-both cap alphabetic;/, 'centrage optique du texte intérieur (Modern Web Guidance)');
  assert.match(badgeTsx, /shapeRendering="crispEdges"/, 'aplat SVG haute DPI à pixels nets');
  assert.match(badgeTsx, /stroke="none"/, 'aucun trait de contour dans le SVG des badges');
  assert.doesNotMatch(badgeTsx, /editor-badge-glyph|editor-badge-inner/, 'badge épuré sans figure intérieure ni double bordure');
  assert.match(code, /@media \(min-resolution: 2dppx\)/, 'calibrage typographique haute densité (2x Retina / 3x)');
});

test('folio : plaque conique gravée, mouvement respecté, vecteurs KaTeX et contrastes forcés', () => {
  assert.match(code, /conic-gradient\(\s*from var\(--folio-pill-angle\)/);
  assert.match(code, /animation: folio-pill-spin 10s linear infinite;/);
  assert.match(code, /animation-play-state: paused;/, 'pause au survol et au focus');
  assert.match(code, /@supports \(\(animation-timeline: view\(\)\) and \(animation-range: entry\)\)/, 'double garde scroll-driven animations');
  assert.match(code, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(code, /@media \(forced-colors: active\)/, 'repli contrastes forcés');
  assert.match(katex, /vec: argument => \(argument\.trim\(\)\.length > 1 \? `\\\\overrightarrow\{\$\{argument\}\}`/, 'vecteur multi-lettres couvert intégralement');
});

test('folio : chirurgies CSS — cascade, dates d’alerte, absences, RTL, Fitts et focus WCAG', () => {
  assert.doesNotMatch(surface, /\.editor-type-badge \{[^}]*line-height: 1\.1 !important;/);
  assert.doesNotMatch(surface, /\.editor-kind-badge \{ min-width: 0 !important;/);
  assert.doesNotMatch(surface, /\.editor-assessment-pill :is\(button, \.editor-document-highlight\) \{[^}]*outline: none !important;/);
  assert.match(surface, /\.editor-assessment-pill :is\(button, \.editor-document-highlight\):focus-visible \{[^}]*outline: 2px solid currentColor;/);
  assert.match(reorder, /\.editor-reorder-handle:focus-visible \{[^}]*outline: 2px solid hsl\(var\(--ring\)\);/);
  assert.match(selection, /\[data-row-state~='editing'\][\s\S]*?outline: none;/);
  assert.doesNotMatch(reading, /--primary: 184 37% 32%/);
  assert.match(reading, /\.editor-reading-table\[dir='rtl'\][\s\S]*?--font-content: var\(--font-arabic-body\)/);
  assert.match(code, /\.editor-reading-table\[dir='rtl'\] \[data-row-content\] > \.editor-reorder-handle \{\s*right: auto;\s*left: 8px;\s*\}/);
  assert.match(code, /:is\(\.editor-type-remark, \.editor-session-note\) \{[\s\S]*?border: 0 !important;[\s\S]*?background: transparent !important;/, 'remarques flottantes sans boîte ni cadre');
  assert.match(code, /\[data-remark-bullet='true'\]::before \{\s*content: '•';/, 'puces discrètes dès 2 remarques');
  assert.match(remarksTsx, /const bulleted = totalCount >= 2;/, 'activation des puces à partir de 2 remarques');
  assert.doesNotMatch(code, /border-inline-start: 2px solid/, 'cadres de contenu purs, sans barre latérale lourde');
  assert.match(table, /data-editor-cell="remark"[\s\S]*?data-remark-cell="true"/);
  assert.doesNotMatch(table, /data-remark-cell="true"[\s\S]{0,240}p-2 editor-type-remark"/);
  assert.match(code, /grid-template-columns: clamp\(44px, 11vw, 48px\)/);
});
