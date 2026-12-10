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

test('sélection : pastille verte arrondie, cercle vide au survol, texte intact', () => {
  assert.match(css, /\[data-row-state~='selected'\] > \[data-row-content\]::before,[^{]*\{\s*border-color: hsl\(var\(--success\) \/ \.22\);\s*background: color-mix\(in srgb, hsl\(var\(--success\)\) 8%, hsl\(var\(--card\)\)\);/, 'la pastille porte la sélection');
  assert.match(css, /\[data-row-state~='editing'\]\),[^{]*\{\s*background: transparent;\s*box-shadow: none;/, 'la rangée elle-même ne se teinte plus');
  assert.doesNotMatch(refinements, /inset 2px 0 0/, 'l’ancienne barre latérale a disparu');
  assert.match(css, /:not\(\[data-row-state~='selected'\]\) > \[data-row-content\]:hover > \.editor-row-check \{[^}]*box-shadow: inset 0 0 0 1\.5px hsl\(var\(--foreground\) \/ \.2\), /, 'cercle vide au survol');
  assert.match(css, /--row-check-size: 22px;/);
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
      assert.ok(['opacity', 'transform', 'stroke-dashoffset', 'background-color', 'box-shadow'].includes(property), `propriété animée : ${property}`);
      assert.ok(Number.parseInt(duration, 10) >= 150 && Number.parseInt(duration, 10) <= 300, `durée hors 150–300 ms : ${part}`);
    }
  }
  assert.match(css, /--row-check-spring: cubic-bezier\(\.22, 1, \.36, 1\);/, 'arrivée douce, sans rebond');
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{[\s\S]*transition: opacity 150ms ease-out;/);
  assert.doesNotMatch(css, /@keyframes|animation:/);
});
