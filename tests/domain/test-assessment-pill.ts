import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

/* La pastille d'une épreuve dans le tableau parle la langue de la page
   Évaluations : même teinte que la carte de sa nature, lue dans la palette
   partagée, jamais une couleur écrite à la main. */
const typeMaps = readFileSync('src/constants/type-maps.ts', 'utf8');
const catalog = readFileSync('src/features/evaluations/kindCatalog.ts', 'utf8');
const renderer = readFileSync('src/features/editor/ContentRenderer.tsx', 'utf8');
const css = readFileSync('src/features/editor/editorRefinements.css', 'utf8');

const toneOf = (source: string, key: string) => source.match(new RegExp(`\\n  '?${key}'?: \\{[^\\n]*?tone: '([a-z]+)'`))?.[1];

test('chaque épreuve du cahier reprend la teinte de sa carte Évaluations', () => {
  assert.equal(typeMaps.includes('badgeColor'), false, 'plus de couleur de pastille codée en dur');
  const pairs: Array<[string, string]> = [
    ['controle_continu', 'controle'],
    ['controle_court', 'controle_court'],
    ['controle_global', 'controle_global'],
    ['oral', 'oral'],
    ['devoir_maison', 'maison'],
    ['colle', 'colle'],
    ['evaluation_diagnostic', 'evaluation_diagnostic'],
    ['examen_blanc', 'examen_blanc'],
    ['olympiade', 'olympiade'],
    ['concours', 'concours'],
    ['correction_controle_continu', 'correction_controle_continu'],
  ];
  for (const [notebookType, catalogKey] of pairs) {
    const tone = toneOf(typeMaps, notebookType);
    assert.ok(tone, `${notebookType} a une teinte`);
    assert.equal(tone, toneOf(catalog, catalogKey), `${notebookType} : même teinte que la carte ${catalogKey}`);
  }
});

test('la pastille porte la palette partagée, le titre seul, sans icône ajoutée', () => {
  assert.match(renderer, /data-tone=\{config\.tone \?\? 'blue'\} className="editor-assessment-pill evaluation-tone /);
  assert.doesNotMatch(renderer, /editor-assessment-pill__icon|KindIcon/, 'aucune icône dans la pastille');
  assert.doesNotMatch(css, /editor-assessment-pill__icon/);
  assert.doesNotMatch(renderer, /editor-assessment-pill[^"]*rounded-full/);
  assert.doesNotMatch(renderer, /config\.icon/, 'pas d’icône de nature non plus');
  assert.match(css, /\.editor-assessment-pill \{\n    --pill-tone: var\(--tone, hsl\(var\(--primary\)\)\);/);
  assert.match(css, /border-radius: 9999px !important;/, 'capsule au trait, sans boîte');
  assert.match(css, /\.editor-assessment-pill\) \{\n      transition: none !important;/, 'mouvement réduit respecté');
});

test('badges de nature (EXO, DÉF…) : lavis seul, ni liseré ni tranche épaisse à gauche', () => {
  const badge = css.slice(css.indexOf('.editor-reading-table[data-editor-table] .editor-kind-badge {'), css.indexOf('/* ── Date'));
  assert.doesNotMatch(badge, /inset -?[23]px 0 0/, 'plus de trait gras d’un côté');
  assert.doesNotMatch(badge, /box-shadow: inset 0 0 0 1px/, 'plus de liseré autour');
});
