import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const css = readFileSync('src/features/editor/editorSelection.css', 'utf8');
const row = readFileSync('src/features/editor/TableRow.tsx', 'utf8');
const entry = readFileSync('src/features/editor/editorTable.css', 'utf8');
const refinements = readFileSync('src/features/editor/editorRefinements.css', 'utf8');

test('sélection : la coche est toujours rendue, muette pour les lecteurs d’écran', () => {
  assert.match(row, /<span className="editor-row-check" aria-hidden="true">\s*<svg viewBox="0 0 20 20"><path d="[^"]+" pathLength=\{1\} \/><\/svg>/);
  assert.doesNotMatch(row, /\{isSelected && <span className="editor-row-check"/, 'pas de rendu conditionnel : la sortie est animée');
  assert.match(entry, /@import '\.\/editorAiry\.css';\s*@import '\.\/editorSelection\.css';/);
  assert.match(css, /@media not screen \{\s*\.editor-row-check \{ display: none; \}/, 'jamais sur le papier');
});

test('sélection : fond vert léger, plus de barre latérale, texte intact', () => {
  assert.match(css, /background: color-mix\(in srgb, hsl\(var\(--success\)\) 8%, hsl\(var\(--card\)\)\);\s*box-shadow: none;/);
  assert.match(refinements, /\[data-row-state~='selected'\] \{\s*box-shadow: inset 2px/, 'l’ancienne barre est bien celle que la sélection annule');
  assert.doesNotMatch(css, /line-through/, 'texte jamais barré');
  assert.match(css, /--reading-handle-inset: 4\.25rem;/, 'réserve fixe sur grand écran : aucun décalage au clic');
  assert.match(css, /padding-right: max\(var\(--reading-cell-inset, \.75rem\), 2\.5rem\);/);
  assert.match(css, /\.editor-row-content--sortable > \.editor-row-check \{ right: 40px; \}/, 'la coche ne chevauche pas la poignée');
});

test('sélection : mouvement court, en ressort, et sobre si mouvement réduit', () => {
  const transitions = [...css.matchAll(/transition: ([^;]+);/g)].map(match => match[1]);
  for (const value of transitions) {
    if (value === 'none') continue;
    for (const part of value.split(/,(?![^(]*\))/)) {
      const [property, duration] = part.trim().split(/\s+/);
      assert.ok(['opacity', 'transform', 'stroke-dashoffset'].includes(property), `propriété animée : ${property}`);
      assert.ok(Number.parseInt(duration, 10) >= 150 && Number.parseInt(duration, 10) <= 300, `durée hors 150–300 ms : ${part}`);
    }
  }
  assert.match(css, /--row-check-spring: cubic-bezier\(\.34, 1\.56, \.64, 1\);/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{[\s\S]*transition: opacity 150ms ease-out;/);
  assert.doesNotMatch(css, /@keyframes|animation:/);
});
