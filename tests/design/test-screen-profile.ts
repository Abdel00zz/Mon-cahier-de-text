import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { classifyScreen, screenTextScale } from '../../src/domain/display/screenProfile';

test('profil d’écran : téléphone, tablette, portable, bureau et grand écran se distinguent', () => {
  assert.equal(classifyScreen({ width: 390, height: 844, touch: true }), 'phone');
  assert.equal(classifyScreen({ width: 700, height: 360, touch: true }), 'phone-landscape');
  assert.equal(classifyScreen({ width: 820, height: 1180, touch: true }), 'tablet', 'tablette en portrait');
  assert.equal(classifyScreen({ width: 1366, height: 1024, touch: true }), 'tablet', 'tablette en paysage');
  assert.equal(classifyScreen({ width: 900, height: 700, touch: false }), 'tablet', 'fenêtre étroite sur ordinateur');
  assert.equal(classifyScreen({ width: 1440, height: 900, touch: false }), 'laptop');
  assert.equal(classifyScreen({ width: 1920, height: 1080, touch: false }), 'desktop');
  assert.equal(classifyScreen({ width: 3200, height: 1800, touch: false }), 'wide');
  assert.equal(classifyScreen({ width: 1440, height: 900, touch: true }), 'laptop', 'portable tactile avec souris : pas une tablette');
});

test('profil d’écran : le facteur de texte est continu, borné et croissant avec la distance de lecture', () => {
  const widths: Array<[Parameters<typeof screenTextScale>[0], number]> = [
    ['phone', 320], ['phone', 390], ['phone', 767], ['tablet', 768], ['tablet', 1366],
    ['laptop', 1024], ['laptop', 1599], ['desktop', 1600], ['desktop', 2399], ['wide', 2400], ['wide', 3840],
  ];
  for (const [profile, width] of widths) {
    const scale = screenTextScale(profile, width);
    assert.ok(scale >= 0.9 && scale <= 1.3, `${profile} ${width}px : ${scale}`);
  }
  assert.ok(screenTextScale('phone', 430) > screenTextScale('phone', 360), 'deux téléphones n’ont pas le même texte');
  assert.ok(screenTextScale('tablet', 768) >= 1.05, 'tablette légèrement agrandie pour le confort de lecture');
  assert.ok(screenTextScale('desktop', 2000) > screenTextScale('laptop', 1400), 'un écran de bureau lit plus grand qu’un portable');
  assert.ok(screenTextScale('wide', 3000) > screenTextScale('desktop', 2000));
  assert.equal(screenTextScale('laptop', 100), screenTextScale('laptop', 1024), 'borné en dessous');
  assert.equal(screenTextScale('laptop', 9999), screenTextScale('laptop', 1599), 'borné au-dessus');
});

test('profil d’écran : posé avant le premier rendu, base du cahier dérivée du profil et du réglage', () => {
  const main = readFileSync('src/app/main.tsx', 'utf8');
  assert.match(main, /initScreenProfile\(\)/, 'profil détecté au démarrage');
  assert.ok(main.indexOf('initScreenProfile()') < main.indexOf('root.render'), 'avant le premier rendu');
  const tokens = readFileSync('src/styles/screen-profile.css', 'utf8');
  assert.match(tokens, /--screen-base-px: 16px;/);
  assert.match(tokens, /\[data-screen='phone'\], \[data-screen='phone-landscape'\]\) \{\s*--screen-base-px: 11\.5px;/);
  assert.match(tokens, /html\[data-screen='tablet'\] \{\s*--screen-base-px: 16\.5px;/);
  const layout = readFileSync('src/features/editor/editorFolioLayout.css', 'utf8');
  assert.match(layout, /--editor-scale: calc\(var\(--screen-base-px, 16px\) \* var\(--screen-text-scale, 1\) \* var\(--app-text-density, 1\) \* \.95\);/);
});
