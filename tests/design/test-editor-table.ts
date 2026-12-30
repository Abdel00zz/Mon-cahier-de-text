import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { readPalettes } from '../readPalettes';

/*
 * Tableau du cahier à l'écran : six feuilles (tableTokens, tablePage, tableCells,
 * tableText, tableBadges, tableStates). Ces tests gardent les RÉSULTATS (contraste,
 * hiérarchie, cibles tactiles, papier intact), pas la lettre de chaque règle.
 */
const DIR = 'src/features/editor';
const SHEETS = ['tableTokens', 'tablePage', 'tableCells', 'tableText', 'tableBadges', 'tableStates'];
const read = (path: string) => readFileSync(path, 'utf8');
const sheet = (name: string) => read(`${DIR}/${name}.css`).replace(/\/\*[\s\S]*?\*\//g, '');
const all = SHEETS.map(sheet).join('\n');
const tokens = sheet('tableTokens');

// ── Couleurs : évaluation de hsl() et color-mix(in oklab) comme le navigateur ──
type Color = [number, number, number];
const linear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const fromHsl = (h: number, s: number, l: number): Color => {
  const a = (s / 100) * Math.min(l / 100, 1 - l / 100);
  const channel = (n: number) => { const k = (n + h / 30) % 12; return linear(l / 100 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))); };
  return [channel(0), channel(8), channel(4)];
};
const toLab = ([r, g, b]: Color): Color => {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
};
const fromLab = ([L, a, b]: Color): Color => {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
};
const mix = (a: Color, percent: number, b: Color): Color => {
  const [x, y] = [toLab(a), toLab(b)];
  return fromLab(x.map((v, i) => (v * percent + y[i] * (100 - percent)) / 100) as Color);
};
const luminance = ([r, g, b]: Color) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const contrast = (a: Color, b: Color) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
const triplet = (source: string, name: string): Color => {
  const match = [...source.matchAll(new RegExp(`--${name}:\\s*([\\d.]+)\\s+([\\d.]+)%\\s+([\\d.]+)%`, 'g'))].at(-1);
  assert.ok(match, `jeton --${name} introuvable`);
  return fromHsl(Number(match[1]), Number(match[2]), Number(match[3]));
};
const block = (selector: string, needle: string) => {
  const found = [...tokens.matchAll(/([^{}]+)\{([^{}]*)\}/g)].find(([, head, body]) => head.trim().endsWith(selector) && body.includes(needle)
    && (selector.startsWith('.dark') || !head.includes('.dark')));
  assert.ok(found, `${selector} avec ${needle}`);
  return found[2];
};
const percent = (source: string, pattern: RegExp) => { const match = source.match(pattern); assert.ok(match, String(pattern)); return Number(match[1]); };
const RANKS = ['theorem', 'definition', 'property', 'remark', 'activity', 'practice', 'example', 'method'];

const themes = readPalettes().flatMap(palette => {
  const defaults = read('src/styles/dark-refinements.css');
  return [{ id: `${palette.id} clair`, dark: false, css: palette.light, card: triplet(palette.light, 'card') },
    { id: `${palette.id} sombre`, dark: true, css: palette.dark, card: triplet(palette.dark.includes('--dark-sheet-hsl') ? palette.dark : defaults, 'dark-sheet-hsl') }];
});

test('tableau : six feuilles, dans l’ordre, et plus aucune ancienne couche', () => {
  const entry = read(`${DIR}/editorTable.css`);
  assert.deepEqual([...entry.matchAll(/@import '\.\/(\w+)\.css'/g)].map(match => match[1]), SHEETS);
  assert.match(read(`${DIR}/MainTable.tsx`), /import '\.\/editorTable\.css';/);
  const leftovers = readdirSync(DIR).filter(file => /^editor(Airy|Atelier|Atmosphere|Columns|Folio|Reading|Refinements|Registre|RowStates|Sections|Selection|Typography)/.test(file));
  assert.deepEqual(leftovers, [], 'une couche de plus ne corrige pas les précédentes');
});

test('tableau : écran seulement, sans !important, sans couleur hors jetons', () => {
  for (const name of SHEETS) {
    const outside = sheet(name).replace(/@media (not )?screen[^{]*\{(?:[^{}]|\{(?:[^{}]|\{(?:[^{}]|\{[^{}]*\})*\})*\})*\}/g, '').trim();
    assert.equal(outside, '', `${name} : tout vit sous @media screen`);
    assert.doesNotMatch(sheet(name), /!important/, `${name} : la spécificité suffit`);
    if (name !== 'tableTokens') assert.doesNotMatch(sheet(name), /#[0-9a-f]{3,8}\b|\bhsla?\(\s*\d|\brgba?\(\s*\d/i, `${name} : couleurs des jetons`);
  }
});

test('pastilles : lisibles (AA) dans les sept thèmes, clair et sombre', () => {
  const badges = sheet('tableBadges');
  const inkShare = percent(badges, /color: color-mix\(in oklab, var\(--kind\) (\d+)%, var\(--ink\)\)/);
  const solidFill = percent(badges, /background: color-mix\(in oklab, var\(--kind\) (\d+)%, var\(--sheet\)\)/);
  const solidInk = percent(badges, /color: color-mix\(in oklab, var\(--kind\) (\d+)%, hsl\(var\(--foreground\)\)\)/);
  for (const theme of themes) {
    const kinds = block(theme.dark ? '.dark .editor-reading-table' : '.editor-reading-table', '--kind-theorem');
    const tint = percent(kinds, /--kind-tint: (\d+)%/);
    const ink = triplet(theme.css, 'foreground');
    for (const rank of RANKS) {
      const match = kinds.match(new RegExp(`--kind-${rank}: hsl\\((\\d+) (\\d+)% (\\d+)%\\)`));
      assert.ok(match, `${rank} défini`);
      const kind = fromHsl(Number(match[1]), Number(match[2]), Number(match[3]));
      const solid = rank === 'theorem' || rank === 'definition';
      const [bg, text] = !solid ? [mix(kind, tint, theme.card), mix(kind, inkShare, ink)]
        : theme.dark ? [mix(kind, solidFill, theme.card), mix(kind, solidInk, ink)] : [kind, theme.card];
      assert.ok(contrast(bg, text) >= 4.5, `${theme.id}, ${rank} : ${contrast(bg, text).toFixed(2)}`);
    }
  }
});

test('textes : dates, mentions et remarques lisibles, filets visibles dans chaque thème', () => {
  const mute = percent(tokens, /--ink-mute: color-mix\(in oklab, hsl\(var\(--foreground\)\) (\d+)%/);
  const accent = percent(tokens, /--accent-ink: color-mix\(in oklab, hsl\(var\(--primary\)\) (\d+)%/);
  const lines = (dark: boolean) => { const css = block(dark ? '.dark .editor-reading-table' : '.editor-reading-table', '--rule:');
    return ['rule', 'rule-soft'].map(name => percent(css, new RegExp(`--${name}: color-mix\\(in oklab, hsl\\(var\\(--foreground\\)\\) (\\d+)%`))); };
  const stamp = percent(sheet('tableCells'), /\.editor-date-stamp \{\s*background: color-mix\(in oklab, hsl\(var\(--primary\)\) (\d+)%/);
  for (const theme of themes) {
    const ink = triplet(theme.css, 'foreground');
    const primary = triplet(theme.css, 'primary');
    const accentInk = mix(primary, accent, ink);
    assert.ok(contrast(mix(primary, stamp, theme.card), accentInk) >= 4.5, `${theme.id}, date : ${contrast(mix(primary, stamp, theme.card), accentInk).toFixed(2)}`);
    assert.ok(contrast(theme.card, mix(ink, mute, triplet(theme.css, 'muted-foreground'))) >= 4.5, `${theme.id}, mentions`);
    assert.ok(contrast(theme.card, ink) >= 10, `${theme.id}, titres : ${contrast(theme.card, ink).toFixed(2)}`);
    const [rule, soft] = lines(theme.dark).map(share => contrast(theme.card, mix(ink, share, theme.card)));
    assert.ok(rule >= (theme.dark ? 4 : 9), `${theme.id}, traits noirs : ${rule.toFixed(2)}`);
    assert.ok(soft >= 1.8 && soft < rule / 1.8, `${theme.id}, tirets plus légers que les traits : ${soft.toFixed(2)}`);
  }
});

test('tailles : une seule échelle, décroissante, et tout suit « Taille du texte »', () => {
  assert.equal((all.match(/--editor-scale:/g) ?? []).length, 1);
  assert.match(tokens, /--editor-scale: calc\(var\(--screen-base-px, [\d.]+px\) \* var\(--screen-text-scale, 1\) \* var\(--app-text-density, 1\)\);/);
  const ladder = ['chapter', 'section', 'subsection', 'subsubsection', 'item', 'description', 'remark'];
  const phoneAt = tokens.indexOf('@media (max-width: 767px)');
  const size = (source: string, name: string) => source.match(new RegExp(`--editor-fs-${name}: calc\\(var\\(--editor-scale\\) \\* ([\\d.]+)\\)`))?.[1];
  const base = Object.fromEntries([...ladder, 'date', 'marker', 'badge'].map(name => [name, Number(size(tokens.slice(0, phoneAt), name))]));
  const phone = Object.fromEntries(Object.keys(base).map(name => [name, Number(size(tokens.slice(phoneAt), name) ?? base[name])]));
  for (const [label, scale] of [['ordinateur', base], ['téléphone', phone]] as const) {
    for (let i = 1; i < ladder.length; i++) assert.ok(scale[ladder[i - 1]] > scale[ladder[i]], `${label} : ${ladder[i - 1]} > ${ladder[i]}`);
  }
  const phoneBase = Number(read('src/styles/screen-profile.css').match(/phone-landscape'\]\) \{\s*--screen-base-px: ([\d.]+)px/)?.[1]);
  assert.ok(phoneBase * phone.item >= 12, 'une ligne de contenu se lit à 12 px au moins');
  assert.ok(phoneBase * phone.badge >= 9.5, 'une pastille reste lisible sur téléphone');
  // Aucune taille fixe : sinon un texte resterait petit quand l'enseignant agrandit.
  for (const name of ['tableCells', 'tableText', 'tableBadges']) {
    for (const [, value] of sheet(name).matchAll(/font(?:-size)?: ([^;]+);/g)) {
      assert.match(value, /var\(--(?:editor-fs-|fs)|^inherit$|^[\d.]+em$/, `${name} : ${value}`);
    }
  }
});

test('polices : quatre graisses dessinées, voix du style choisi', () => {
  assert.deepEqual([...tokens.matchAll(/--w-\w+: (\d+);/g)].map(match => Number(match[1])), [700, 600, 500, 400]);
  assert.doesNotMatch(all, /font-weight: \d{3}(?<!600);/, 'les graisses viennent des jetons (seul le titre de la barre écrit 600)');
  const fonts = read('src/styles/fonts.css');
  for (const weight of ['400', '500', '600']) {
    assert.ok(fonts.includes(`/fonts/ibm-plex-sans-arabic-${weight}.woff2`), `arabe ${weight} déclaré`);
    assert.ok(existsSync(`public/fonts/ibm-plex-sans-arabic-${weight}.woff2`), `arabe ${weight} livré`);
  }
  for (const voice of ['latin-display', 'latin-body', 'arabic-display', 'arabic-body']) assert.ok(tokens.includes(`var(--typo-${voice})`), voice);
  assert.match(tokens, /--voice-label: var\(--typo-label, var\(--font-mono\)\);/);
  assert.match(sheet('tableText'), /\.dark \.editor-reading-table \{ -webkit-font-smoothing: antialiased;/, 'lissage fin en sombre seulement : il amaigrit le texte foncé');
});

test('traits : deux verticaux épais et continus peints par la feuille, 1 px ailleurs', () => {
  const page = sheet('tablePage');
  assert.equal((page.match(/linear-gradient\(var\(--rule\) 0 0\) var\(--edge-(?:date|note)\) 0 \/ var\(--rule-v\) 100% no-repeat/g) ?? []).length, 2);
  assert.doesNotMatch(sheet('tableCells'), /border-inline:|border-(?:inline-)?(?:start|end):/, 'aucun filet vertical par ligne : pas de coupure entre deux rangées');
  assert.doesNotMatch(all, /border[^;:]*: (?:1\.\d|2|3)px/, 'cadre et séparations : 1 px');
  assert.deepEqual([...tokens.matchAll(/--rule-v: ([\d.]+)px;/g)].map(match => Number(match[1])), [2, 1.5], 'verticaux : ordinateur, puis téléphone');
  assert.doesNotMatch(tokens, /#000\b|hsl\(0 0% 0%\)/, 'noir du thème, jamais le noir pur');
  for (const file of ['TableRow.tsx', 'SessionGroupRow.tsx']) assert.doesNotMatch(read(`${DIR}/${file}`), /border-[tbse]\b/, `${file} : les traits viennent des feuilles`);
  assert.match(page, /\[dir='rtl'\] \{\s*--edge-date: calc\(100% - var\(--col-date\) \+ var\(--rule-v\)\);/, 'miroir en arabe');
});

test('effets : rien par-dessus le texte, mouvement court et facultatif', () => {
  assert.doesNotMatch(all, /@keyframes|animation:|animation-timeline|conic-gradient|mix-blend-mode|feTurbulence/);
  for (const [, value] of all.matchAll(/transition: ([^;]+);/g)) {
    for (const [, duration] of value.matchAll(/ (\d+)ms/g)) assert.ok(Number(duration) >= 150 && Number(duration) <= 300, `durée hors 150–300 ms : ${value}`);
  }
  for (const name of ['tableCells', 'tableText', 'tableStates']) {
    assert.match(sheet(name), /@media \(prefers-reduced-motion: reduce\)/, name);
    assert.match(sheet(name), /@media \(forced-colors: active\)/, name);
  }
});

test('cibles : 44 px pour chaque rangée, remarque et document', () => {
  assert.match(tokens, /--row-pad: max\(var\(--row-air\), calc\(\(44px - var\(--line\)\) \/ 2\)\);/);
  const cells = sheet('tableCells');
  assert.match(cells, /\[data-remark-cell\] \{[^}]*min-height: 44px;/);
  assert.match(cells, /\.editor-doc-chip \{[^}]*min-width: 44px;\s*min-height: 44px;/);
  assert.match(sheet('tableText'), /@media \(pointer: coarse\) \{ \.editor-document-highlight \{ min-height: 44px; \} \}/);
  assert.match(read('src/styles/editor-surface.css'), /input:focus, select:focus, textarea:focus \{ font-size: max\(16px, 1em\) !important/, 'pas de zoom automatique sur iOS');
});

test('dates : « jj-mm », cellule vide qui propose « + Date », libellé lu en toutes lettres', () => {
  const cells = read(`${DIR}/tableRowCells.tsx`);
  const row = read(`${DIR}/TableRow.tsx`);
  const group = read(`${DIR}/SessionGroupRow.tsx`);
  assert.match(cells, /\.join\('-'\)/, 'jour et mois en chiffres');
  assert.match(cells, /\{date\.year && <span className="editor-date-year">-\{date\.year\}<\/span>\}/, 'l’année reste dans le document (papier)');
  assert.match(cells, /title=\{date\.label\}/, 'forme longue dans l’info-bulle');
  assert.match(row, /data-add-label=\{!hasAssignedDate && !isHeading && onOpenDateModal \? t\('editor\.addDate'\) : undefined\}/);
  assert.match(sheet('tableCells'), /\[data-next-content\] \[data-editor-cell='date'\]\[data-add-label\]::after \{[^}]*opacity: 1;/, 'visible d’emblée sur le prochain contenu à dater');
  for (const source of [row, group]) assert.match(source, /aria-label=\{dateCellLabel\(/);
  assert.match(sheet('tableCells'), /top: calc\(var\(--editor-head-h, 112px\) \+ 8px\);/, 'date collante sous la barre');
  assert.match(read(`${DIR}/Header.tsx`), /useStickyHeadHeight\(headingRef\)/);
});

test('remarques : puces dès deux entrées, « + Note » sur une cellule vide', () => {
  assert.match(read(`${DIR}/RemarkEntries.tsx`), /const bulleted = totalCount >= 2;/);
  assert.match(read(`${DIR}/tableRowCells.tsx`), /data-add-label=\{editable && !shouldMerge && !value && !sessionAnnotation \? t\('editor\.addNote'\) : undefined\}/);
  assert.match(read(`${DIR}/SessionGroupRow.tsx`), /data-add-label=\{remarkIsEmpty && onOpenRemark \? t\('editor\.addNote'\) : undefined\}/);
  assert.match(read(`${DIR}/MainTable.tsx`), /data-editor-cell="remark"[\s\S]*?data-remark-cell="true"/);
});

test('sélection : coche toujours rendue, muette pour les lecteurs d’écran, jamais imprimée', () => {
  const row = read(`${DIR}/TableRow.tsx`);
  assert.match(row, /<span className="editor-row-check" aria-hidden="true">\s*<svg viewBox="0 0 20 20"><path d="[^"]+" pathLength=\{1\} \/><\/svg>/);
  assert.doesNotMatch(row, /\{isSelected && <span className="editor-row-check"/, 'pas de rendu conditionnel : la sortie est animée');
  const states = sheet('tableStates');
  assert.match(states, /@media not screen \{\s*\.editor-row-check \{ display: none; \}/);
  assert.match(states, /\.editor-row-content--sortable > \.editor-row-check \{ inset-inline-end: 40px; \}/, 'la coche ne chevauche pas la poignée');
  assert.match(read(`${DIR}/editorRowReorder.css`), /\.editor-reorder-handle:focus-visible \{[^}]*outline: 2px solid hsl\(var\(--ring\)\);/);
});

test('barre haute : une ligne dès la tablette, 44 px au doigt', () => {
  const page = sheet('tablePage');
  assert.match(page, /@media screen and \(min-width: 640px\) \{\s*\[data-editor-root\] \.editor-sticky-head \{\s*display: flex;/);
  assert.match(page, /\[data-editor-root\] main \{[^}]*max-width: 1360px;/);
  assert.match(page, /\[data-editor-toolbar\] \{ min-height: 44px;/);
  assert.match(page, /\.editor-title-editable \{ max-width: none; overflow: hidden; text-overflow: ellipsis; \}/, 'nom de classe sur une ligne');
});

test('mise en page : titres alignés, remarques groupées, séance sans vide entre les contenus', () => {
  const text = sheet('tableText');
  assert.match(text, /\.editor-lesson-row \{\s*display: grid;/);
  assert.doesNotMatch(text, /\.editor-lesson-row \{ display: block/, 'un titre long ne revient jamais sous sa pastille, même sur téléphone');
  assert.match(read(`${DIR}/ContentRenderer.tsx`), /<span dir="ltr" className="editor-type-page">/, 'la page suit le titre');
  // Collées une par une, deux remarques s'écrivaient l'une sur l'autre au défilement.
  assert.match(sheet('tableCells'), /:is\(\.editor-session-date, \.editor-session-remark\) \{\s*position: sticky;/);
  assert.match(read(`${DIR}/SessionGroupRow.tsx`), /'auto '\.repeat\(visualRowCount - 1\)\}1fr/);
  assert.match(tokens, /@media \(pointer: coarse\) \{\s*\.editor-reading-table \{ --content-end: 20px; \}/);
});

test('symboles hors formule : dessinés par les polices embarquées, pas par l’appareil', () => {
  const faces = read('src/styles/fonts.css').split('@font-face').filter(face => face.includes("'Cahier Math'"));
  assert.equal(faces.length, 4);
  const covered = (char: string) => faces.some(face => face.match(/unicode-range: ([^;]+);/)![1].split(', ').some(range => {
    const [from, to = from] = range.replace('U+', '').split('-').map(hex => parseInt(hex, 16));
    return char.codePointAt(0)! >= from && char.codePointAt(0)! <= to;
  }));
  for (const char of '≤≥→⇒⇔∞∈∀∃∑∏∫√∩∪⊂∅≈αβπθ') assert.ok(covered(char), char);
  for (const char of 'aéA1=+ن') assert.ok(!covered(char), `${char} reste à la police du texte`);
});

test('synchronisation : flèches qui tournent, puis coche verte', () => {
  const control = read(`${DIR}/EditorSaveControl.tsx`);
  const save = read(`${DIR}/editor-save.css`);
  assert.match(control, /\{tone === 'green' \? <Check \/> : <RefreshCw \/>\}/);
  assert.match(save, /\.editor-sync-icon \.lucide \{\s*animation: editor-sync-spin 1\.1s linear infinite;/);
  assert.match(save, /\[data-sync-tone='green'\] \.editor-sync-icon \{\s*animation: editor-sync-check 260ms/);
  assert.match(save, /@media \(prefers-reduced-motion: no-preference\)/);
});

test('formules : un vecteur de plusieurs lettres est couvert en entier', () => {
  assert.match(read('src/lib/config/katex.ts'), /vec: argument => \(argument\.trim\(\)\.length > 1 \? `\\\\overrightarrow\{\$\{argument\}\}`/);
});
