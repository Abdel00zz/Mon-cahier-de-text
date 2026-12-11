import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import {
  CONTENT_TYPOGRAPHIES,
  CONTENT_TYPOGRAPHY_FAMILIES,
  DEFAULT_CONTENT_TYPOGRAPHY,
  contentFontRequests,
  normalizeContentTypography,
  printFamily,
} from '../../src/constants/contentTypography';
import { SYNCABLE_KEYS } from '../../src/infrastructure/sync/syncSettings';
import { THEME_PALETTES } from '../../src/constants/themePalettes';

const read = (path: string) => readFileSync(path, 'utf8');
const typography = read('src/styles/typography.css');
const fonts = read('src/styles/fonts.css');

/** Le bloc CSS d'un style : `:root` pour le défaut, `html[data-typography=…]` sinon. */
const styleBlock = (id: string) => {
  const anchor = id === DEFAULT_CONTENT_TYPOGRAPHY
    ? `[data-typography-preview='${id}'] {`
    : `html[data-typography='${id}'],\n[data-typography-preview='${id}'] {`;
  const start = typography.indexOf(anchor);
  assert.ok(start >= 0, `bloc ${id}`);
  return typography.slice(start, typography.indexOf('}', start));
};

test('huit styles typographiques, « Registre » par défaut', () => {
  assert.deepEqual([...CONTENT_TYPOGRAPHIES], ['registre', 'atelier', 'jakarta-inter', 'fira', 'jakarta-dm', 'outfit-manrope', 'editorial', 'geist']);
  assert.equal(DEFAULT_CONTENT_TYPOGRAPHY, 'registre');
  assert.deepEqual(CONTENT_TYPOGRAPHY_FAMILIES.registre, {
    latinDisplay: 'Source Serif 4', latinBody: 'Source Serif 4', arabicDisplay: 'IBM Plex Sans Arabic', arabicBody: 'IBM Plex Sans Arabic',
  });
  assert.deepEqual(CONTENT_TYPOGRAPHY_FAMILIES.atelier, {
    latinDisplay: 'Fraunces', latinBody: 'Plus Jakarta Sans', arabicDisplay: 'IBM Plex Sans Arabic', arabicBody: 'IBM Plex Sans Arabic',
  });
  assert.deepEqual(CONTENT_TYPOGRAPHY_FAMILIES['jakarta-inter'], {
    latinDisplay: 'Plus Jakarta Sans', latinBody: 'Inter', arabicDisplay: 'Alexandria', arabicBody: 'IBM Plex Sans Arabic',
  });
  assert.deepEqual(CONTENT_TYPOGRAPHY_FAMILIES['outfit-manrope'], {
    latinDisplay: 'Outfit', latinBody: 'Manrope', arabicDisplay: 'Alexandria', arabicBody: 'Cairo',
  });
  assert.deepEqual(CONTENT_TYPOGRAPHY_FAMILIES.geist, {
    latinDisplay: 'Geist', latinBody: 'Inter', arabicDisplay: 'Alexandria', arabicBody: 'Readex Pro',
  });
});

test('une valeur inconnue ou absente retombe sur le style par défaut', () => {
  for (const value of [undefined, null, 42, '', 'manuscrit', 'Geist', 'constructor', 'toString']) {
    assert.equal(normalizeContentTypography(value), 'registre');
  }
  for (const id of CONTENT_TYPOGRAPHIES) assert.equal(normalizeContentTypography(id), id);
});

test('chaque style a son bloc CSS, fidèle aux familles déclarées, et chaque famille est embarquée', () => {
  for (const id of CONTENT_TYPOGRAPHIES) {
    const block = styleBlock(id);
    const families = CONTENT_TYPOGRAPHY_FAMILIES[id];
    assert.match(block, new RegExp(`--typo-latin-display: '${families.latinDisplay}'`), `${id} : titres latins`);
    assert.match(block, new RegExp(`--typo-latin-body: '${families.latinBody}'`), `${id} : corps latin`);
    assert.match(block, new RegExp(`--typo-arabic-display: '${families.arabicDisplay}'`), `${id} : titres arabes`);
    assert.match(block, new RegExp(`--typo-arabic-body: '${families.arabicBody}'`), `${id} : corps arabe`);
    for (const family of Object.values(families)) {
      assert.match(fonts, new RegExp(`font-family: '${family}';`), `${family} déclarée dans fonts.css`);
    }
  }
});

test('la portée « contenu » couvre le cahier, les documents et l’impression ; l’interface reste fixe', () => {
  const scope = typography.match(/:where\(([^)]*)\) \{\n  --font-latin-body: var\(--typo-latin-body\);/);
  assert.ok(scope, 'les racines du contenu sont remappées sur le style');
  for (const selector of ['[data-editor-table]', '.content-fields', '.editor-heading__title', '.devoir-document', '.doc-sheet-header', '.pedagogical-print-root', '.print-document']) {
    assert.ok(scope[1].includes(selector), selector);
  }
  assert.ok(!scope[1].includes('[data-editor-root]'), 'la barre d’outils de l’éditeur garde la police de l’interface');
  const root = typography.slice(typography.indexOf(':root {'), typography.indexOf('}', typography.indexOf(':root {')));
  assert.match(root, /--font-latin-display: var\(--ui-latin-display\);/);
  assert.match(root, /--font-latin-body: var\(--ui-latin-body\);/);
  assert.match(root, /--font-arabic-display: var\(--ui-arabic-display\);/);
  assert.match(root, /--font-arabic-body: var\(--ui-arabic-body\);/);
  // Les rôles dérivés sont recalculés à la frontière du contenu, dans les deux sens d'écriture.
  assert.match(typography, /:where\(\[data-editor-table\], [^)]*\),\n:where\(\[data-content-direction='ltr'\]\)/);
  assert.match(typography, /:root:lang\(ar\) :where\(\[data-editor-table\], [^)]*\):not\(\[dir='ltr'\]\)/);
});

test('les thèmes ne changent que les couleurs', () => {
  for (const id of THEME_PALETTES.filter(palette => palette !== 'ardoise')) {
    assert.doesNotMatch(read(`src/styles/palettes/${id}.css`), /--font-|font-family/, id);
  }
});

test('le style est posé sur <html> avant le premier rendu puis par useTheme, et reste propre à l’appareil', () => {
  const html = read('index.html');
  assert.match(html, /var typographies = \['registre', 'atelier', 'jakarta-inter', 'fira', 'jakarta-dm', 'outfit-manrope', 'editorial', 'geist'\];/, 'liste identique à CONTENT_TYPOGRAPHIES');
  assert.match(html, /html\.setAttribute\('data-typography', typographies\.indexOf\(stored\.contentTypography\) >= 0 \? stored\.contentTypography : 'registre'\);/);
  assert.match(read('src/hooks/useTheme.ts'), /document\.documentElement\.dataset\.typography = typography;/);
  assert.match(read('src/app/App.tsx'), /useTheme\(config\.theme, config\.appTextSize, config\.palette, config\.contentTypography\)/);
  assert.equal((SYNCABLE_KEYS as readonly string[]).includes('contentTypography'), false, 'comme le thème, le style reste sur l’appareil');
  const tab = read('src/features/settings/components/AppearanceTab.tsx');
  assert.match(tab, /<TypographyPicker value=\{currentTypography\}/);
  assert.match(tab, /contentTypography: DEFAULT_CONTENT_TYPOGRAPHY \}/, 'Réinitialiser remet aussi le style par défaut');
});

test('repères : Inter à l’écran pour « Registre », chasse fixe pour les autres styles', () => {
  const registre = styleBlock('registre');
  assert.match(registre, /--typo-label: 'Inter', system-ui;/);
  assert.match(typography, /html\[data-typography\]:not\(\[data-typography='registre'\]\) \{ --typo-label: initial; \}/, 'les autres styles retombent sur la chasse fixe');
  assert.match(read('src/features/editor/editorRegistre.css'), /--reg-label: var\(--typo-label, var\(--font-mono\)\);/);
});

test('repères techniques en JetBrains Mono : pastilles, sigles imprimés, pages et horaires', () => {
  assert.match(fonts, /font-family: 'JetBrains Mono'; src: url\('@fontsource-variable\/jetbrains-mono/);
  const badge = read('src/styles/editor-surface.css');
  assert.match(badge.slice(badge.indexOf('.content-badge {')), /^[^}]*font-family: var\(--font-mono\);/);
  assert.match(read('src/features/editor/editorTypography.css'), /:is\(\.editor-kind-badge, \.editor-type-badge, \.editor-type-page\) \{\s*font-family: var\(--font-mono\);/);
  assert.match(read('src/features/editor/editorReading.css'), /:is\(\.editor-type-section, \.editor-type-subsection, \.editor-type-subsubsection\) > bdi\[dir\] \{\s*font-family: var\(--font-mono\);/, 'repères A, 1, i à l’écran');
  const print = read('src/features/editor/print.css');
  for (const selector of ['.print-document .editor-section-letter', '.print-document .editor-type-subsection > bdi', '.print-document .editor-type-subsubsection > bdi', '.print-document .print-item-kind']) {
    const start = print.indexOf(`${selector} {`);
    assert.ok(start >= 0, selector);
    assert.match(print.slice(start, print.indexOf('}', start)), /font-family: var\(--font-mono\);/, selector);
  }
  assert.match(print, /\.print-item-page \{[^}]*font-family: var\(--font-mono\)/, 'pages du manuel');
  assert.match(read('src/features/editor/printViewModel.ts'), /@bottom-center[^\n]*font-family: 'JetBrains Mono Print', 'JetBrains Mono'/, 'numéros de page');
  assert.match(read('src/features/settings/components/schedule.css'), /\.schedule-hour-label \{[^}]*font-family: var\(--font-mono\);/, 'horaires');
});

test('les fontes à charger suivent le style : titres, corps, arabe et chasse fixe', () => {
  const requests = contentFontRequests('editorial', '10pt').map(({ descriptor }) => descriptor);
  assert.deepEqual(requests, ['600 10pt "Source Serif 4"', '400 10pt "Source Sans 3"', '600 10pt "Cairo"', '400 10pt "IBM Plex Sans Arabic"', '500 10pt "JetBrains Mono"']);
});

test('papier : chaque famille imprimée a ses instances statiques, déclarées et câblées', () => {
  const printFonts = read('src/styles/printFonts.css');
  const declared = new Set([...printFonts.matchAll(/font-family: '([^']+)'/g)].map(match => match[1]));
  for (const style of CONTENT_TYPOGRAPHIES) {
    const families = Object.values(CONTENT_TYPOGRAPHY_FAMILIES[style]).map(printFamily);
    for (const family of families) {
      if (family.endsWith(' Print')) assert.ok(declared.has(family), `${family} déclarée (${style})`);
      // Le bloc du style place la famille du papier en tête de chaque jeton imprimé.
      assert.match(styleBlock(style), new RegExp(`--typo-print-[a-z-]+: '${family}'`), `${family} en tête (${style})`);
    }
    // Les rôles demandés au chargement sont ceux de la pile imprimée.
    for (const { descriptor } of contentFontRequests(style, '10pt', { print: true })) {
      const family = /"([^"]+)"/.exec(descriptor)![1];
      assert.ok(declared.has(family) || family === 'Fira Sans' || family === 'IBM Plex Sans Arabic', descriptor);
    }
  }
  // Instances statiques seulement (une graisse par face) : jamais de plage variable.
  assert.doesNotMatch(printFonts, /font-weight: \d+ \d+/);
  assert.doesNotMatch(printFonts, /fontsource-variable/);
  // Le papier bascule sur ces jetons ; l'écran n'en télécharge aucun.
  assert.match(typography, /\.print-document,\n\.pedagogical-print-root \{\n  --typo-latin-display: var\(--typo-print-latin-display\);/);
  assert.match(read('src/features/editor/PrintView.tsx'), /import '@\/styles\/printFonts\.css';/);
  assert.match(read('src/components/documents/DocumentPrintButton.tsx'), /printFonts\.css';/);
});

test('papier : pied de page visible et aucune feuille blanche finale', () => {
  // La police du pied `@page` est chargée avant l'impression : une boîte de
  // marge ne la charge jamais elle-même et son texte resterait invisible.
  const footer = /@bottom-center \{[\s\S]*?font-family: '([^']+)'/.exec(read('src/features/editor/printViewModel.ts'))![1];
  const requests = contentFontRequests(DEFAULT_CONTENT_TYPOGRAPHY, '10pt', { print: true }).map(({ descriptor }) => descriptor);
  assert.ok(requests.includes(`400 8pt "${footer}"`), footer);
  assert.ok(!contentFontRequests(DEFAULT_CONTENT_TYPOGRAPHY).some(({ descriptor }) => descriptor.includes('8pt')), 'rien de plus à l’écran');
  // Tout le corps partage la page nommée : un élément placé après le
  // document ne force plus de changement de page (feuille blanche).
  assert.match(read('src/features/editor/printRows.css'), /html:has\(\.print-document\.print-only\), body:has\(\.print-document\.print-only\) \{ page: cahier; \}/);
});
