import assert from 'node:assert/strict';
import test from 'node:test';
import { areEditorFontsLoaded, preloadEditorFonts } from '../../src/features/editor/editorFontLoading';

type FontLoader = Parameters<typeof preloadEditorFonts>[0];

test('les fontes du cahier démarrent en parallèle et partagent le même chargement', async () => {
  const requests: Array<[string, string | undefined]> = [];
  const fontSet: FontLoader = {
    load: async (descriptor, sample) => {
      requests.push([descriptor, sample]);
      return [{} as FontFace];
    },
  };

  const first = preloadEditorFonts(fontSet, 'jakarta-inter');
  const second = preloadEditorFonts(fontSet, 'jakarta-inter');
  assert.equal(first, second, 'les montages concurrents partagent les mêmes requêtes');
  await first;

  assert.equal(requests.length, 5);
  assert.ok(requests.some(([font]) => font === '600 16px "Plus Jakarta Sans"'), 'titres latins');
  assert.ok(requests.some(([font]) => font === '400 16px "Inter"'), 'corps latin');
  assert.ok(requests.some(([font, sample]) => font === '600 16px "Alexandria"' && /[\u0600-\u06FF]/.test(sample ?? '')), 'titres arabes');
  assert.ok(requests.some(([font, sample]) => font === '400 16px "IBM Plex Sans Arabic"' && sample === 'دفتر'), 'corps arabe');
  assert.ok(requests.some(([font]) => font.includes('JetBrains Mono')), 'pastilles en chasse fixe');
});

test('changer de style charge les fontes du nouveau style', async () => {
  const requests: string[] = [];
  const fontSet: FontLoader = { load: async descriptor => { requests.push(descriptor); return [{} as FontFace]; } };
  await preloadEditorFonts(fontSet, 'jakarta-inter');
  await preloadEditorFonts(fontSet, 'editorial');
  assert.ok(requests.includes('600 16px "Source Serif 4"'));
  assert.ok(requests.includes('400 16px "Source Sans 3"'));
  assert.ok(requests.includes('600 16px "Cairo"'));
  assert.equal(requests.length, 10, 'chaque style a ses propres requêtes');
});

test('un échec de fonte est explicite et peut être retenté', async () => {
  let shouldFail = true;
  const fontSet: FontLoader = {
    load: async () => {
      if (shouldFail) return [];
      return [{} as FontFace];
    },
  };

  await assert.rejects(preloadEditorFonts(fontSet, 'fira'), /No editor font face matched/);
  shouldFail = false;
  await preloadEditorFonts(fontSet, 'fira');
});

test('areEditorFontsLoaded détecte de façon synchrone les fontes déjà prêtes', async () => {
  const fontSet: FontLoader = {
    load: async () => [{} as FontFace],
    check: () => false,
  };
  assert.equal(areEditorFontsLoaded(fontSet, 'registre'), false);
  await preloadEditorFonts(fontSet, 'registre');
  assert.equal(areEditorFontsLoaded(fontSet, 'registre'), true);
  assert.equal(areEditorFontsLoaded({ load: async () => [], check: () => true }, 'editorial'), true);
});
