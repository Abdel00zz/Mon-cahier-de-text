import { readIndexCss } from '../readIndexCss';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { translateLocaleMessage } from '../../src/i18n/messages';

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');

/* Fenêtre hub : cartes-boutons, retour dans l'en-tête, aucun mot répété. */

test('paramètres : le titre de la rubrique vit dans l’en-tête avec le retour, sans doublon de « Paramètres »', () => {
  const modal = read('src/features/settings/ConfigModal.tsx');
  assert.match(modal, /className="hub-back"[\s\S]{0,200}ChevronLeft/, 'bouton de retour dans l’en-tête');
  assert.match(modal, /inSection \? \(/, 'l’en-tête change seulement sous 1024 px, dans une rubrique');
  assert.match(modal, /useMediaQuery\('\(min-width: 1024px\)'\)/, 'la bascule suit la largeur réelle');
  assert.ok(!modal.includes('settings-backbar'), 'plus de ligne de retour dans le contenu');
  const primitives = read('src/features/settings/components/SettingsPrimitives.tsx');
  assert.match(primitives, /sr-only/, 'le titre de rubrique n’est plus affiché deux fois, mais reste lu par les lecteurs d’écran');
  const css = readIndexCss();
  assert.match(css, /\.hub-modal-header\.modal-pro-header \{ min-height: 0;/, 'en-tête compact');
  assert.match(css, /\[data-has-handle='true'\]\.hub-modal \.dialog-close \{ top: 1\.75rem; \}/, 'titre et bouton fermer sur le même axe');
  assert.match(css, /\.hub-back \{[\s\S]{0,200}width: 2\.75rem;[\s\S]{0,60}height: 2\.75rem;/, 'cible tactile de 44 px');
  assert.match(css, /\[dir='rtl'\] \.hub-back__chevron \{ transform: scaleX\(-1\); \}/, 'chevron inversé en arabe');
});

test('suivi du programme retiré : aucun écran, aucune donnée ni entrée de menu ne subsiste', () => {
  for (const path of ['src/features/editor/modals/AnalysisModal.tsx', 'src/components/curriculum', 'src/hooks/useCurriculumCatalog.ts',
    'src/hooks/useCurriculumProgress.ts', 'src/domain/curriculum/officialCurriculum.ts', 'public/doc_officiel']) {
    assert.equal(existsSync(new URL(`../../${path}`, import.meta.url)), false, path);
  }
  assert.ok(!read('src/features/editor/Toolbar.tsx').includes('onOpenAnalyse'));
  assert.ok(!read('src/features/editor/EditorModals.tsx').includes("'analyse'"));
});

test('textes des paramètres : chaque clé existe en français, anglais et arabe', () => {
  const files = [
    'src/features/settings/ConfigModal.tsx',
  ];
  for (const file of files) {
    const keys = [...read(file).matchAll(/\bt\('([a-zA-Z0-9_.]+)'/g)].map(match => match[1]);
    for (const key of keys) {
      const values = (['fr', 'en', 'ar'] as const).map(locale => translateLocaleMessage(locale, key));
      assert.ok(values.every(value => value && value !== key), `${file} : clé manquante ${key}`);
    }
  }
});
