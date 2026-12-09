import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import postcss from 'postcss';

const css = readFileSync('src/features/dashboard/dashboardBackdrop.css', 'utf8');
const component = readFileSync('src/features/dashboard/DashboardBackdrop.tsx', 'utf8');
const app = readFileSync('src/app/App.tsx', 'utf8');

test('fond du tableau de bord : calque décoratif inerte, derrière le contenu', () => {
  assert.match(component, /aria-hidden="true"/, 'ignoré des lecteurs d’écran');
  assert.match(css, /\.dashboard-backdrop \{[^}]*position: fixed;[^}]*z-index: 0;[^}]*pointer-events: none;/, 'sous le contenu, sans capter le doigt');
  assert.match(app, /backgroundView === 'dashboard' && !isAuthView && !isBooting && <DashboardBackdrop \/>/, 'monté seulement sur le tableau de bord');
});

test('fond du tableau de bord : mouvement composité, coupé quand il le faut', () => {
  let keyframes = 0;
  postcss.parse(css).walkAtRules('keyframes', rule => {
    keyframes += 1;
    rule.walkDecls(decl => assert.equal(decl.prop, 'transform', `${rule.params}: ${decl.prop}`));
  });
  assert.ok(keyframes >= 3, 'trois halos animés');
  for (const match of css.matchAll(/animation-duration: (\d+)s/g)) assert.ok(Number(match[1]) >= 20, 'dérive lente');
  assert.match(css, /prefers-reduced-motion: reduce\) \{\s*\.dashboard-backdrop__halo \{ animation: none;/, 'figé si moins d’animations');
  assert.match(css, /@media print \{\s*\.dashboard-backdrop \{ display: none; \}/, 'absent du papier');
  assert.match(css, /forced-colors: active\) \{\s*\.dashboard-backdrop \{ display: none; \}/, 'absent en contraste forcé');
});

test('fond du tableau de bord : couleurs du thème uniquement, teinte légère', () => {
  assert.doesNotMatch(css, /#[0-9a-f]{3,8}\b|rgb\(\d|hsl\(\d/i, 'aucune couleur écrite en dur');
  for (const match of css.matchAll(/hsl\(var\(--[\w-]+\)\)\) (\d+)%, transparent\)/g))
    assert.ok(Number(match[1]) <= 12, `teinte discrète (${match[1]} %)`);
  assert.match(css, /\.dark \.dashboard-backdrop/, 'réglage propre au mode sombre');
});
