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

test('la pastille porte la palette partagée et l’icône de sa nature, en rayons imbriqués', () => {
  assert.match(renderer, /data-tone=\{config\.tone \?\? 'blue'\} className="editor-assessment-pill evaluation-tone /);
  assert.match(renderer, /<span aria-hidden="true" className="editor-assessment-pill__icon"><KindIcon \/><\/span>/);
  assert.doesNotMatch(renderer, /editor-assessment-pill[^"]*rounded-full/);
  assert.match(css, /\.editor-assessment-pill \{\n    --pill-tone: var\(--tone, #2563eb\);/);
  assert.match(css, /border-radius: 9px !important;/);
  assert.match(css, /\.editor-assessment-pill__icon \{[^}]*border-radius: 5px;/);
  assert.match(css, /\.editor-assessment-pill\) \{\n      transition: none !important;/, 'mouvement réduit respecté');
});
