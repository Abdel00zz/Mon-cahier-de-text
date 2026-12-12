import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

// Registre : la feuille de la maquette « tableau éditorial », à l'écran.
const css = readFileSync('src/features/editor/editorRegistre.css', 'utf8');
const code = css.replace(/\/\*[\s\S]*?\*\//g, '');

/** Bloc d'une règle, depuis son sélecteur jusqu'à l'accolade fermante. */
const rule = (selector: string, from = code) => {
  const start = from.indexOf(`${selector} {`);
  assert.ok(start >= 0, selector);
  return from.slice(start, from.indexOf('}', start));
};
const tokens = (block: string) => Object.fromEntries([...block.matchAll(/(--reg-[a-z-]+): (\d+) (\d+(?:\.\d+)?)% (\d+(?:\.\d+)?)%;/g)].map(m => [m[1], [Number(m[2]), Number(m[3]) / 100, Number(m[4]) / 100]]));

/** Luminance relative WCAG d'un triplet HSL. */
const luminance = ([h, s, l]: number[]) => {
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const channel = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  const lin = (v: number) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(channel(0)) + 0.7152 * lin(channel(8)) + 0.0722 * lin(channel(4));
};
const contrast = (a: number[], b: number[]) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

test('registre : écran seulement, chargé après atmosphère et avant folio', () => {
  assert.match(readFileSync('src/features/editor/editorTable.css', 'utf8'), /@import '\.\/editorAtmosphere\.css';\s*@import '\.\/editorRegistre\.css';\s*@import '\.\/editorFolio\.css';\s*$/);
  assert.match(code.trim(), /^@media screen \{[\s\S]*\}$/, 'un seul bloc écran : l’impression garde son dessin');
  assert.doesNotMatch(code, /transform|animation/, 'aucun mouvement ajouté (prefers-reduced-motion inchangé)');
});

test('registre : chaque rang de badge lisible en clair et en sombre (AA)', () => {
  const light = tokens(rule('[data-editor-root]'));
  const dark = tokens(rule('.dark [data-editor-root]'));
  for (const rank of ['thm', 'def', 'propr', 'rem', 'exo', 'act', 'neutral']) {
    for (const [mode, palette] of [['clair', light], ['sombre', dark]] as const) {
      const bg = palette[`--reg-${rank}-bg`];
      const ink = palette[`--reg-${rank}-ink`];
      assert.ok(bg && ink && palette[`--reg-${rank}-line`], `${rank} défini en ${mode}`);
      assert.ok(contrast(bg, ink) >= 4.5, `${rank} en ${mode} : ${contrast(bg, ink).toFixed(2)}`);
      assert.ok(ink[2] < 0.98, `${rank} en ${mode} : pas de blanc pur`);
    }
  }
});

test('registre : rangs d’autorité, texte selon le rang, repères en Inter', () => {
  assert.match(code, /\.editor-kind-badge:is\(\[data-content-type='théorème'\][^{]*\{\s*--reg-bg: var\(--reg-thm-bg\)/, 'théorème plein');
  assert.match(code, /\.editor-kind-badge\[data-content-type='définition'\] \{\s*--reg-bg: var\(--reg-def-bg\)/, 'définition pleine');
  assert.match(code, /\.editor-kind-badge\[data-content-type='remarque'\] \{\s*--reg-bg: var\(--reg-rem-bg\)/, 'remarque sable');
  assert.match(code, /\[data-content-type='définition'\]\)\) \.editor-type-item-title \{\s*color: var\(--reg-title-ink\);\s*font-weight: 560;/, 'un théorème ou une définition s’écrit plus fort');
  assert.match(code, /\[data-content-type='remarque'\]\) \.editor-type-item-title \{[^}]*font-weight: 440;/, 'une remarque plus doucement');
  assert.match(code, /--reg-label: var\(--typo-label, var\(--font-mono\)\);/);
  // Les valeurs par défaut restent moins spécifiques que les rangs.
  assert.match(code, /\[data-editor-root\] \.editor-kind-badge \{ --reg-bg: var\(--reg-neutral-bg\);/);
});

test('registre : le mélange garde la carte, le fleuron et le reflet', () => {
  assert.doesNotMatch(code, /--atmo-card-radius|editor-sticky-head/, 'la carte et la barre ne changent pas');
  assert.match(rule('[data-editor-root] .editor-reading-table .editor-type-chapter::after'), /center \/ 100% 1\.5px no-repeat/, 'fleuron conservé, filet de 1,5 px');
  assert.match(code, /\.editor-assessment-pill \{\s*border: 1\.25px solid/, 'trait de 1,25 px sur l’épreuve');
  assert.match(code, /border-inline-start: 2\.5px solid hsl\(var\(--reg-note-edge\)\);/, 'liseré de remarque au début de lecture');
  assert.match(code, /border: 1px dashed hsl\(var\(--reg-notice-line\)\);/, 'séance absente en pointillés');
  // Les titres de paragraphe et de sous-paragraphe ne sont pas soulignés.
  assert.doesNotMatch(code, /\.editor-type-(sub)*section > span|text-decoration|border-block-end/, 'aucun soulignement des titres');
});
