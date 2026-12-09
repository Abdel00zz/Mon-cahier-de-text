import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { THEME_PALETTES, normalizeThemePalette, paletteSelectionPatch } from '../../src/constants/themePalettes';
import { SYNCABLE_KEYS } from '../../src/infrastructure/sync/syncSettings';
import { readPalettes } from '../readPalettes';

const read = (path: string) => readFileSync(path, 'utf8');
const tokens = (block: string) => new Set([...block.matchAll(/--([a-z0-9-]+):/g)].map(([, name]) => name));
const lightness = (block: string, token: string) => Number(block.match(new RegExp(`--${token}: [\\d.]+ [\\d.]+% ([\\d.]+)%`))![1]);
/** Mode-independent tokens live in the light block only. */
const SHARED = new Set(['font-latin-display', 'font-arabic-display', 'font-dashboard-title', 'radius']);

test('thèmes : chaque palette redéfinit tous les jetons de couleur d’Ardoise, en clair et en sombre', () => {
  const palettes = readPalettes();
  const defaultLight = tokens(palettes.find(palette => palette.id === 'ardoise')!.light);
  const defaultDark = tokens(palettes.find(palette => palette.id === 'ardoise')!.dark);
  for (const { id, light, dark } of palettes.filter(palette => palette.id !== 'ardoise')) {
    const lightTokens = tokens(light);
    const darkTokens = tokens(dark);
    for (const token of defaultLight) if (token !== 'radius' && !token.startsWith('touch')) assert.ok(lightTokens.has(token), `${id} clair : --${token}`);
    for (const token of defaultDark) assert.ok(darkTokens.has(token), `${id} sombre : --${token}`);
    // Le bloc clair s'applique aussi en sombre : chaque couleur doit y être redéfinie.
    for (const token of lightTokens) if (!SHARED.has(token)) assert.ok(darkTokens.has(token), `${id} sombre doit redéfinir --${token}`);
    assert.ok(lightTokens.has('editor-rule-hsl'), `${id} : --editor-rule-hsl`);
    // Ces jetons se déduisent de --primary, --card et --border : un thème ne les fixe plus.
    for (const token of [...lightTokens, ...darkTokens]) assert.doesNotMatch(token, /^(?:codex|control)-/, `${id} : --${token} dérivé, pas fixé`);
    for (const token of ['dark-rule-hsl', 'dark-sheet-hsl', 'dark-raised-hsl', 'dark-chip-hsl', 'dark-gloss-hsl']) assert.ok(darkTokens.has(token), `${id} : --${token}`);
  }
});

test('thèmes : neutres teintés, jamais de blanc ni de noir purs, sombre plus foncé que clair', () => {
  for (const { id, light, dark } of readPalettes()) {
    for (const block of [light, dark]) {
      assert.doesNotMatch(block, /#(?:fff(?:fff)?|000(?:000)?)\b|\b0 0% (?:0|100)%/i, `${id} : blanc ou noir pur`);
      for (const surface of ['background', 'card']) {
        const saturation = Number(block.match(new RegExp(`--${surface}: [\\d.]+ ([\\d.]+)%`))![1]);
        assert.ok(saturation >= 2, `${id} : --${surface} teinté (${saturation} %)`);
      }
    }
    assert.ok(lightness(dark, 'background') < lightness(light, 'background') - 50, `${id} : fond sombre`);
    assert.ok(lightness(dark, 'card') > lightness(dark, 'background'), `${id} : élévation des cartes en sombre`);
  }
});

test('thèmes : chaque fichier est importé après les raffinements sombres et hors couche', () => {
  const index = read('src/styles/index.css');
  const refinements = index.indexOf('@import "./dark-refinements.css";');
  for (const id of THEME_PALETTES.filter(palette => palette !== 'ardoise')) {
    const at = index.indexOf(`@import "./palettes/${id}.css";`);
    assert.ok(at > refinements, `${id} importé après dark-refinements`);
    const css = read(`src/styles/palettes/${id}.css`);
    assert.doesNotMatch(css, /^\s*@layer/m, `${id} : hors couche pour l'emporter sur Ardoise`);
    assert.ok(css.includes(`:root[data-palette='${id}'],\n[data-palette-preview='${id}'] {`), `${id} : bloc clair et aperçu`);
    assert.ok(css.includes(`:root[data-palette='${id}'].dark,\n[data-palette-preview='${id}'][data-preview-dark] {`), `${id} : bloc sombre et aperçu`);
  }
});

test('thèmes : le script de démarrage connaît exactement les mêmes palettes', () => {
  const html = read('index.html');
  const list = html.match(/var palettes = \[([^\]]+)\]/)![1].split(',').map(value => value.trim().replace(/'/g, ''));
  assert.deepEqual(list, [...THEME_PALETTES]);
  assert.match(html, /setAttribute\('data-palette'/);
  assert.match(html, /classList\.add\('dark'\)/);
});

test('thèmes : la couleur des barres système au démarrage égale le fond de chaque thème', () => {
  const html = read('index.html');
  const table = JSON.parse(html.match(/var backgrounds = (\{[^}]+\});/)![1].replace(/'/g, '"').replace(/(\w+):/g, '"$1":')) as Record<string, [string, string]>;
  const hex = (css: string) => {
    const [h, s, l] = [...css.matchAll(/--background:\s*([\d.]+)\s+([\d.]+)%\s+([\d.]+)%/g)].pop()!.slice(1).map(Number);
    const a = (s / 100) * Math.min(l / 100, 1 - l / 100);
    const f = (n: number) => { const k = (n + h / 30) % 12; return l / 100 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)); };
    return `#${[f(0), f(8), f(4)].map(x => Math.round(x * 255).toString(16).padStart(2, '0')).join('')}`;
  };
  assert.deepEqual(Object.keys(table), [...THEME_PALETTES]);
  for (const palette of readPalettes()) {
    assert.deepEqual(table[palette.id], [hex(palette.light), hex(palette.dark)], `${palette.id} : fond clair et sombre`);
  }
  assert.match(html, /meta\[name="theme-color"\][\s\S]*?setAttribute\('content', backgrounds\[palette\]\[dark \? 1 : 0\]\)/);
  assert.match(html, /meta\[name="color-scheme"\][\s\S]*?dark \? 'dark' : 'light'/);
  for (const manifest of ['public/manifest.webmanifest', 'public/manifest-ar.webmanifest']) {
    const json = JSON.parse(read(manifest)) as { theme_color: string; background_color: string };
    assert.equal(json.theme_color, table.ardoise[0], `${manifest} : barre au fond Ardoise`);
    assert.equal(json.background_color, table.ardoise[0], `${manifest} : écran de lancement au fond Ardoise`);
  }
});

test('thèmes : réglage local, jamais synchronisé ; valeur inconnue ramenée à Ardoise', () => {
  assert.ok(!(SYNCABLE_KEYS as string[]).includes('palette'));
  assert.equal(normalizeThemePalette('manuscrit'), 'manuscrit');
  assert.equal(normalizeThemePalette('notion'), 'ardoise');
  assert.equal(normalizeThemePalette(undefined), 'ardoise');
  assert.equal(normalizeThemePalette('atelier'), 'ardoise', 'un ancien réglage Atelier ouvre en Ardoise');
  assert.deepEqual(paletteSelectionPatch('nuit', 'light'), { palette: 'nuit', theme: 'dark' });
  assert.deepEqual(paletteSelectionPatch('nuit', 'system'), { palette: 'nuit' });
  assert.deepEqual(paletteSelectionPatch('epure', 'light'), { palette: 'epure' });
});

test('thèmes : les documents gardent leur police de titres, les fontes des thèmes sont déclarées', () => {
  const typography = read('src/styles/typography.css');
  const pin = typography.slice(typography.indexOf(':where(.devoir-document, .doc-sheet-header, .pedagogical-print-root) {'));
  assert.match(pin, /--font-latin-display: 'Source Serif 4', Georgia;/);
  assert.match(pin, /--font-arabic-display: 'IBM Plex Sans Arabic', system-ui;/);
  assert.match(read('src/features/editor/print.css'), /--font-display: var\(--content-font-latin\);/);
  assert.match(read('src/features/editor/editorTypography.css'), /--font-latin-display: var\(--font-latin-body\);/);
  const fonts = read('src/styles/fonts.css');
  for (const family of ['Geist', 'Alexandria', 'Playpen Sans', 'Playpen Sans Arabic', 'Nunito', 'Source Sans 3', 'Inter', 'Source Serif 4']) {
    assert.match(fonts, new RegExp(`font-family: '${family}';`), family);
  }
  for (const id of THEME_PALETTES.filter(palette => palette !== 'ardoise')) {
    const families = read(`src/styles/palettes/${id}.css`).match(/--font-latin-display: '([^']+)'/)![1];
    assert.match(fonts, new RegExp(`font-family: '${families}';`), `${id} : ${families} déclarée`);
  }
});
