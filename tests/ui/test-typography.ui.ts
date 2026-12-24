import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import postcss from 'postcss';
import { classTitleStyle, dashboardTitleStyle } from '../../src/constants/classTitleTypography';
import { ContentRenderer } from '../../src/features/editor/ContentRenderer';
import { LocaleProvider } from '../../src/i18n/LocaleProvider';

test('les titres des cartes, listes et pages respectent la politique commune de la langue', () => {
  for (const rtl of [false, true]) {
    for (const role of ['card', 'list', 'page'] as const) {
      const style = classTitleStyle(rtl, role);
      assert.equal(style.fontFamily, 'var(--font-display)');
      assert.equal(style.fontSize, undefined, 'la famille ne redimensionne pas le titre');
      assert.equal(style, classTitleStyle(rtl, role), 'le rendu réutilise sa recette');
    }
  }
  for (const locale of ['fr', 'ar', 'en'] as const) {
    assert.equal(dashboardTitleStyle(locale).fontFamily, 'var(--font-display)');
  }
});

test('les fontes arabes et latines ont des plages unicode disjointes sans mélange', () => {
  const arabicFamilies = new Set(['IBM Plex Sans Arabic', 'Alexandria', 'Cairo', 'Readex Pro']);
  const latinFamilies = new Set(['Plus Jakarta Sans', 'Inter', 'JetBrains Mono', 'Fira Sans', 'DM Sans', 'Outfit', 'Manrope', 'Source Serif 4', 'Source Sans 3', 'Geist']);
  const seenArabic = new Set<string>();
  const seenLatin = new Set<string>();
  postcss.parse(readFileSync('src/styles/fonts.css', 'utf8')).walkAtRules('font-face', face => {
    const declarations = new Map<string, string>();
    face.walkDecls(declaration => { declarations.set(declaration.prop, declaration.value); });
    const family = declarations.get('font-family')?.replaceAll("'", '');
    if (!family) return;
    const parseRanges = () => (declarations.get('unicode-range') ?? '').split(',').map(range => {
      const [start, end = start] = range.trim().replace(/^U\+/i, '').split('-');
      return [Number.parseInt(start, 16), Number.parseInt(end, 16)];
    });
    const covers = (ranges: number[][], code: number) => ranges.some(([start, end]) => code >= start && code <= end);
    if (arabicFamilies.has(family)) {
      seenArabic.add(family);
      const ranges = parseRanges();
      for (const character of 'ClasseÉéàç0123456789') assert.equal(covers(ranges, character.codePointAt(0)!), false, `${family} : ${character}`);
      for (const character of 'العربية') assert.equal(covers(ranges, character.codePointAt(0)!), true, `${family} : ${character}`);
    }
    if (latinFamilies.has(family)) {
      seenLatin.add(family);
      const ranges = parseRanges();
      for (const character of 'ClasseÉéàç') assert.equal(covers(ranges, character.codePointAt(0)!), true, `${family} : ${character}`);
      for (const character of 'العربية') assert.equal(covers(ranges, character.codePointAt(0)!), false, `${family} : ${character}`);
    }
  });
  assert.deepEqual(seenArabic, arabicFamilies);
  assert.deepEqual(seenLatin, latinFamilies);
});

test('le tableau suit le style typographique choisi, l’interface garde ses polices fixes', () => {
  const editor = readFileSync('src/features/editor/tableTokens.css', 'utf8');
  const fonts = readFileSync('src/styles/fonts.css', 'utf8');
  assert.match(editor, /--voice-title:\s*'Cahier Math', var\(--typo-latin-display\), var\(--typo-arabic-display\)/);
  assert.match(editor, /--voice-text:\s*'Cahier Math', var\(--typo-latin-body\), var\(--typo-arabic-body\)/);
  for (const source of [editor, fonts]) assert.doesNotMatch(source, /Lexend|Bricolage|Figtree|Playpen|Nunito|Latin Modern/, 'anciennes fontes retirées');
  assert.ok(fonts.includes('@fontsource-variable/plus-jakarta-sans/files/plus-jakarta-sans-latin-wght-normal.woff2'));
  assert.ok(fonts.includes('@fontsource-variable/jetbrains-mono/files/jetbrains-mono-latin-wght-normal.woff2'));
  const typography = readFileSync('src/styles/typography.css', 'utf8');
  const root = typography.slice(typography.indexOf(':root {'), typography.indexOf('}', typography.indexOf(':root {')));
  assert.match(root, /--ui-latin-display: 'Plus Jakarta Sans', 'Inter'/, 'titres de l’interface');
  assert.match(root, /--ui-latin-body: 'Inter'/, 'corps de l’interface');
  assert.match(root, /--ui-arabic-display: 'Alexandria'/, 'titres arabes de l’interface');
  assert.match(root, /--ui-arabic-body: 'IBM Plex Sans Arabic'/, 'corps arabe de l’interface');
  assert.match(root, /--font-mono: 'JetBrains Mono'/, 'chasse fixe');
  assert.match(typography, /:where\(\[data-editor-table-header\]\) \{[^}]*--font-latin-body: var\(--ui-latin-body\);/, 'les en-têtes de colonnes restent dans la police de l’interface');
  assert.ok(fonts.includes("font-family: 'IBM Plex Sans Arabic'"));
  for (const file of ['ibm-plex-sans-arabic-400', 'ibm-plex-sans-arabic-500', 'ibm-plex-sans-arabic-600']) {
    assert.ok(fonts.includes(`/fonts/${file}.woff2`));
    assert.ok(readFileSync(`public/fonts/${file}.woff2`).byteLength > 1000);
  }
});

test('les pastilles de nature sont un aplat sans aucune ligne', () => {
  const badge = readFileSync('src/features/editor/tableBadges.css', 'utf8');
  const keys = readFileSync('src/constants/type-keys.ts', 'utf8');
  assert.match(badge, /\.editor-kind-badge \{[^}]*border: 0;/, 'pas de contour');
  assert.doesNotMatch(badge, /box-shadow/, 'pas de liseré');
  assert.doesNotMatch(keys.slice(keys.indexOf('contentBadgeClass')), /ring-1/, 'pas d’anneau');
});

test('les cellules de date restent centrées, en rangée simple, en séance et en absence', () => {
  const cells = readFileSync('src/features/editor/tableCells.css', 'utf8');
  assert.match(cells, /:is\(\[data-editor-cell='date'\], \[data-session-cell='date'\]\) \{\s*align-items: center;/, 'rangée simple et séance fusionnée');
  assert.match(cells, /\[data-absence-date\] \{ display: flex; justify-content: center;/, 'séance absente');
  assert.match(cells, /\.editor-date-entry \{ display: grid; justify-items: center;/);
});

test('les titres structurels restent centrés, le corps du cahier sur le bord de lecture', () => {
  const content = readFileSync('src/features/editor/ContentRenderer.tsx', 'utf8');
  assert.match(content, /editor-type-chapter flex w-full items-center justify-center text-center/, 'le titre de chapitre est centré');
  assert.match(content, /const justificationClass = 'justify-center text-center'/, 'l’évaluation de tête est centrée');
  assert.doesNotMatch(content, /isCenteredInApp/, 'plus de centrage conditionnel : une seule règle pour les titres de tête');
  assert.match(content, /editor-type-section editor-indent-1 font-semibold tracking-tight text-foreground py-1 flex items-baseline gap-1\.5 sm:gap-2 text-start/, 'les sections gardent le bord de lecture');
});

test('tous les blocs de tête occupent la colonne et se centrent', () => {
  // Sans `w-full`, le titre se rétracte sur son texte : `justify-center` ne
  // centrait plus rien et le bloc restait collé au bord de lecture (≈ 48 px
  // d’écart mesurés). Chaque type de tête doit donc porter la largeur entière.
  const types = ['evaluation_diagnostic', 'devoir_maison', 'controle_continu', 'controle_court', 'controle_global',
    'oral', 'correction_devoir_maison', 'correction_controle_continu', 'examen_blanc', 'olympiade', 'concours', 'colle'];
  for (const type of types) {
    const html = renderToStaticMarkup(React.createElement(LocaleProvider, { locale: 'fr', manageDocument: false, children:
      React.createElement(ContentRenderer, {
        data: { type, title: 'Titre du bloc' },
        elementType: type as React.ComponentProps<typeof ContentRenderer>['elementType'],
        indices: { chapterIndex: 0, itemIndex: 0 },
        showDescriptions: true,
      }),
    }));
    assert.match(html, /class="editor-type-top flex w-full [^"]*justify-center text-center/, `${type} est centré sur toute la largeur de la colonne`);
  }
  const chapter = renderToStaticMarkup(React.createElement(LocaleProvider, { locale: 'fr', manageDocument: false, children:
    React.createElement(ContentRenderer, { data: { type: 'chapter', title: 'Chapitre 1' }, elementType: 'chapter', indices: { chapterIndex: 0 } }),
  }));
  assert.match(chapter, /editor-type-chapter flex w-full items-center justify-center text-center/, 'le chapitre est centré sur toute la largeur');
});

test('les remarques suivent la lecture du cahier et les retours système restent dans la police de l’interface', () => {
  const typography = readFileSync('src/styles/typography.css', 'utf8');
  assert.ok(typography.includes('--font-feedback: var(--font-sans)'));
  assert.ok(!typography.includes(".editor-type-remark[dir='rtl']"));
  assert.match(readFileSync('src/features/editor/tableCells.css', 'utf8'), /:is\(\.editor-type-remark, \.editor-session-note\) \{[^}]*font: [^;]*var\(--voice-text\);/);
});

test('le tableau éditeur recalcule ses polices selon la langue du texte (dir="ltr" vs dir="rtl") même en interface arabe', () => {
  const typography = readFileSync('src/styles/typography.css', 'utf8');

  assert.match(typography, /:where\(\[data-content-direction='ltr'\]\)[\s\S]*?--font-editor-title:\s*var\(--font-latin-display\)/, 'les titres de contenu LTR utilisent la famille de l’interface');
  assert.match(typography, /:where\(\[data-content-direction='ltr'\]\)[\s\S]*?--font-content:\s*var\(--font-latin-reading\)/, 'les blocs LTR reçoivent les polices françaises');
  assert.match(typography, /:where\(\[data-content-direction='rtl'\]\)[\s\S]*?--font-content:\s*var\(--font-arabic-body\)/, 'les blocs RTL reçoivent les polices arabes');
  // Dans le tableau, l'ordre des polices s'inverse dès qu'un bloc est en arabe.
  const tokens = readFileSync('src/features/editor/tableTokens.css', 'utf8');
  assert.match(tokens, /\.editor-reading-table \[dir='rtl'\] \{\s*--voice-title: 'Cahier Math', var\(--typo-arabic-display\)[^;]*;\s*--voice-text: 'Cahier Math', var\(--typo-arabic-body\)/);

  const renderInArabicApp = (element: React.ReactElement) =>
    renderToStaticMarkup(React.createElement(LocaleProvider, { locale: 'ar', manageDocument: false, children: element }));

  const frenchItemHtml = renderInArabicApp(
    React.createElement(ContentRenderer, {
      data: {
        type: 'definition',
        number: '1',
        title: 'Continuité d’une fonction sur un intervalle',
        description: 'Soit $f$ une fonction définie sur $I$.\n1) $f$ est continue sur $I$.',
        page: '42',
      },
      elementType: 'item',
      indices: { chapterIndex: 0, itemIndex: 0 },
      showDescriptions: true,
    }),
  );

  assert.match(frenchItemHtml, /dir="ltr"[^>]* class="editor-lesson-row/, 'la ligne française est détectée LTR en app arabe');
  assert.match(frenchItemHtml, /editor-kind-badge[^"]*" dir="ltr"/, 'le badge DÉF reste LTR');
  assert.match(frenchItemHtml, /dir="ltr" class="editor-type-item-title/, 'le titre français reste LTR');
  assert.match(frenchItemHtml, /editor-type-description[^"]*"[^>]*dir="ltr"><bdi dir="ltr">Soit/, 'la description française reste LTR');
  assert.match(frenchItemHtml, /dir="ltr" class="editor-type-page/, 'la référence de page reste LTR');

  const arabicItemHtml = renderInArabicApp(
    React.createElement(ContentRenderer, {
      data: {
        type: 'propriete',
        number: '2',
        title: 'اتصال دالة على مجال',
        description: 'لتكن $f$ دالة معرفة على مجال $I$.',
      },
      elementType: 'item',
      indices: { chapterIndex: 0, itemIndex: 1 },
      showDescriptions: true,
    }),
  );

  assert.match(arabicItemHtml, /dir="rtl"[^>]* class="editor-lesson-row/, 'la ligne arabe est détectée RTL');
  assert.match(arabicItemHtml, /dir="rtl" class="editor-type-item-title/, 'le titre arabe est RTL');
  assert.match(arabicItemHtml, /editor-type-description[^"]*"[^>]*dir="rtl"><bdi dir="rtl">لتكن/, 'la description arabe est RTL');

  const frenchChapterHtml = renderInArabicApp(
    React.createElement(ContentRenderer, {
      data: { type: 'chapter', title: 'Chapitre 1 : Limites et continuité' },
      elementType: 'chapter',
      indices: { chapterIndex: 0 },
    }),
  );
  assert.match(frenchChapterHtml, /dir="ltr" class="editor-type-chapter/, 'le chapitre français reste LTR en app arabe');
  assert.doesNotMatch(frenchChapterHtml, /font-sans/, 'aucun font-sans codé en dur ne remplace Roboto Slab sur le chapitre');

  const arabicChapterHtml = renderInArabicApp(
    React.createElement(ContentRenderer, {
      data: { type: 'chapter', title: 'الفصل الأول : النهايات والاتصال' },
      elementType: 'chapter',
      indices: { chapterIndex: 0 },
    }),
  );
  assert.match(arabicChapterHtml, /dir="rtl" class="editor-type-chapter/, 'le chapitre arabe est RTL');
});


test('cadres de contenu : droits, teintés par la nature, contour fin sur les quatre côtés', () => {
  const css = readFileSync('src/features/editor/tableText.css', 'utf8');
  const frame = css.match(/\n  \.editor-item-description \{[^}]*\}/)?.[0] ?? '';
  assert.match(frame, /border: 1px solid color-mix\(in oklab, var\(--kind\)/);
  assert.match(frame, /border-radius: var\(--radius-ctl\)/);
  assert.doesNotMatch(css, /editor-item-description::before|border-inline-start/, 'plus de barre verticale');
});
