import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

/**
 * Feuilles ramenées sous les jetons du thème (refonte « Ardoise ») : aucune
 * couleur n'y est écrite en dur, sinon elle échappe au changement de thème et
 * réintroduit les bruns, sarcelles et reflets blancs d'avant.
 */
const TOKENISED = [
  'src/features/editor/editor-save.css',
  'src/features/editor/editorSections.css',
  'src/features/editor/editorAiry.css',
  'src/features/editor/editorSelection.css',
  'src/features/editor/editorColumns.css',
  'src/features/editor/editorAtelier.css',
  'src/features/editor/editorAtmosphere.css',
  'src/features/editor/editorRegistre.css',
  'src/features/editor/editorFolio.css',
  'src/features/editor/editorFolioSurface.css',
  'src/features/editor/editorFolioElements.css',
  'src/features/editor/editorFolioBadges.css',
  'src/features/editor/editorFolioLayout.css',
  'src/features/dashboard/addClassCard.css',
  'src/styles/codex-modal.css',
  'src/features/settings/settingsModal.css',
  'src/styles/workspace-shell.css',
  'src/styles/modal-premium-tokens.css',
  'src/components/ui/liquid-modal.css',
  'src/components/ui/modal-motion.css',
  'src/components/navigation/navigation.css',
  'src/features/editor/modals/paperFormModal.css',
  'src/features/settings/components/services.css',
  'src/features/dashboard/dashboardBackdrop.css',
];

/** `#abc` hors masques (`#000` d'un `linear-gradient` de masque), `rgb()`, `hsl(12 …)` littéral. */
const LITERAL = /(?<![\w-])#[0-9a-f]{3,8}\b|\brgba?\(\s*\d|\bhsla?\(\s*\d/i;

test('les feuilles refondues n’écrivent aucune couleur en dur', () => {
  const offenders: string[] = [];
  for (const path of TOKENISED) {
    readFileSync(path, 'utf8').split('\n').forEach((line, index) => {
      const code = line.replace(/\/\*.*?\*\//g, '');
      if (/mask(-image)?:/.test(code)) return;
      if (LITERAL.test(code)) offenders.push(`${path}:${index + 1}  ${line.trim()}`);
    });
  }
  assert.deepEqual(offenders, [], `couleurs hors jetons :\n${offenders.join('\n')}`);
});

test('l’éditeur dérive son encre d’accent du thème', () => {
  const sections = readFileSync('src/features/editor/editorSections.css', 'utf8');
  assert.match(sections, /--editor-accent-ink: color-mix\(in srgb, hsl\(var\(--primary\)\) \d+%, hsl\(var\(--foreground\)\)\)/);
  const reading = readFileSync('src/features/editor/editorReading.css', 'utf8');
  assert.doesNotMatch(reading, /--reading-(teal|note|date):\s*#/, 'plus de sarcelle ni de cuivre en dur');
  const surface = readFileSync('src/styles/editor-surface.css', 'utf8');
  assert.match(surface, /\.editor-date-value:not\(\.text-alert-strong\) \{ color: var\(--editor-accent-ink\); \}/);
});

test('les formulaires refondus n’utilisent ni gris pierre ni couleur arbitraire', () => {
  const files = ['src/features/editor/modals/ContentModal.tsx', 'src/features/editor/modals/ContentFields.tsx', 'src/features/auth/AuthForms.tsx', 'src/features/dashboard/modals/ClassRosterFields.tsx'];
  for (const path of files) {
    assert.doesNotMatch(readFileSync(path, 'utf8'), /(?:bg|text|border|ring)-(?:\[#[0-9a-f]{3,8}\]|stone-\d)/i, `${path} : classes de couleur hors jetons`);
  }
});

test('cartes de classe et emploi du temps tirent leurs couleurs de la même palette, dans le même ordre', () => {
  const unified = /buildUnifiedClassPaletteMap\(classes, (?:persistedClassOrder|resolveDashboardClassOrder\(classes, config\.dashboardClassOrder\))\)/;
  const dashboard = readFileSync('src/features/dashboard/Dashboard.tsx', 'utf8');
  assert.match(dashboard, unified);
  assert.match(dashboard, /persistedClassOrder = useMemo\(\s*\(\) => resolveDashboardClassOrder\(classes, config\.dashboardClassOrder\)/);
  assert.match(readFileSync('src/features/settings/components/ScheduleTab.tsx', 'utf8'), unified);
  const card = readFileSync('src/features/dashboard/ClassCard.tsx', 'utf8');
  assert.doesNotMatch(card, /class-card__chip/, 'pas de pastille à lettres sur la carte');
  assert.match(card, /--class-palette-bg/, 'le fond de la carte suit la palette de la classe');
});
