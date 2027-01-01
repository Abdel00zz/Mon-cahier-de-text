import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { dotPresence, dotWave } from '../../src/features/dashboard/dotWave';

const css = readFileSync('src/features/dashboard/dashboardBackdrop.css', 'utf8');
const component = readFileSync('src/features/dashboard/DashboardBackdrop.tsx', 'utf8');
const field = readFileSync('src/features/dashboard/dotField.ts', 'utf8');
const app = readFileSync('src/app/App.tsx', 'utf8');
const SCREENS = [{ width: 393, height: 852 }, { width: 820, height: 1180 }, { width: 1440, height: 900 }];

test('fond du tableau de bord : calque décoratif inerte, derrière le contenu', () => {
  assert.match(component, /aria-hidden="true"/, 'ignoré des lecteurs d’écran');
  assert.match(css, /\.dashboard-backdrop \{[^}]*position: fixed;[^}]*z-index: 0;[^}]*pointer-events: none;/, 'sous le contenu, sans capter le doigt');
  assert.match(app, /backgroundView === 'dashboard' && !isAuthView && !isBooting && <DashboardBackdrop \/>/, 'monté seulement sur le tableau de bord');
});

test('fond du tableau de bord : couleurs du thème uniquement, points discrets', () => {
  assert.doesNotMatch(css, /#[0-9a-f]{3,8}\b|rgb\(\d|hsl\(\d/i, 'aucune couleur écrite en dur');
  assert.doesNotMatch(css, /gradient/, 'fond uni : ni halo ni tache');
  for (const [, name, value] of css.matchAll(/--dot-(rest|crest)-alpha: ([\d.]+)/g)) assert.ok(Number(value) <= (name === 'rest' ? .22 : .55), `${name} ${value}`);
  assert.match(css, /\.dark \.dashboard-backdrop/, 'réglage propre au mode sombre');
  assert.match(field, /attributeFilter: \['class', 'data-palette', 'dir'\]/, 'redessiné au changement de thème et de langue');
});

test('fond du tableau de bord : rien ne tourne sans raison', () => {
  assert.match(field, /animated && document\.visibilityState === 'visible' && !isModalOpen\(\)/, 'onglet caché et fenêtre ouverte');
  assert.match(field, /transferControlToOffscreen\?\.\(\) \?\? canvas/, 'recopié seulement quand il change, avec repli');
  assert.match(component, /ready && host\.current/, 'jamais avant l’affichage des classes');
  assert.match(component, /prefers-reduced-motion: reduce/, 'grille fixe si moins d’animations');
  assert.match(css, /@media print \{\s*\.dashboard-backdrop \{ display: none; \}/, 'absent du papier');
  assert.match(css, /forced-colors: active\) \{\s*\.dashboard-backdrop \{ display: none; \}/, 'absent en contraste forcé');
});

test('vague de points : toujours entre repos et crête, sans à-coup', () => {
  for (const size of SCREENS) for (let x = 0; x <= size.width; x += 131) for (let y = 0; y <= size.height; y += 142) {
    let before = dotWave(x, y, 0, size);
    for (let seconds = 1 / 30; seconds < 130; seconds += 1 / 30) {
      const now = dotWave(x, y, seconds, size);
      assert.ok(now >= 0 && now <= 1);
      assert.ok(Math.abs(now - before) < .04, `saut de ${now - before} en ${x},${y} à ${seconds} s`);
      before = now;
    }
  }
});

test('vague de points : la crête principale traverse l’écran en 14 à 18 secondes', () => {
  for (const size of SCREENS) {
    const peak = (x: number, y: number, from: number) => {
      let best = from;
      for (let seconds = from; seconds < from + 20; seconds += .05) if (dotWave(x, y, seconds, size) > dotWave(x, y, best, size)) best = seconds;
      return best;
    };
    const start = peak(0, 0, 0);
    const crossing = peak(size.width, size.height, start) - start;
    assert.ok(crossing >= 14 && crossing <= 18, `${size.width} px : ${crossing.toFixed(1)} s`);
  }
});

test('vague de points : en arabe, elle part de la droite', () => {
  const size = SCREENS[0];
  for (const seconds of [0, 4, 11]) assert.equal(dotWave(40, 300, seconds, size), dotWave(size.width - 40, 300, seconds, { ...size, rtl: true }));
});

test('points : plus pâles sous l’en-tête, effacés aux bords', () => {
  const size = SCREENS[2];
  assert.equal(dotPresence(720, 500, size), 1);
  assert.equal(dotPresence(720, 20, size), .5);
  assert.ok(dotPresence(2, 500, size) < .2 && dotPresence(720, 898, size) < .15);
});
