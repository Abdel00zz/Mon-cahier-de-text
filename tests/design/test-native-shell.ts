import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { prefersInstantNavigation, runViewTransition } from '../../src/platform/viewTransition';

const read = (path: string) => readFileSync(path, 'utf8');

test('rail de navigation : pastille 56 × 32, libellé sur une ligne, replié par défaut sur tablette', () => {
  const css = read('src/components/navigation/navigation.css');
  assert.match(css, /--workspace-rail-width: 80px/);
  assert.match(css, /\.workspace-nav-button--compact \.workspace-nav-active \{\s*inset: 4px auto auto 50%; width: 56px; height: 32px;/);
  assert.match(css, /\.workspace-rail-label \{[^}]*white-space: nowrap;/s, 'le libellé du rail ne se coupe jamais');
  assert.match(css, /:hover::before \{ background: hsl\(var\(--foreground\) \/ \.06\); \}/, 'calque d’état au survol');
  assert.match(css, /:active::before \{ background: hsl\(var\(--foreground\) \/ \.1\); \}/, 'calque d’état à la pression');
  const button = read('src/components/navigation/NavigationButton.tsx');
  assert.match(button, /workspace-rail-label/, 'le rail affiche un libellé sous chaque icône');
  const app = read('src/app/App.tsx');
  assert.match(app, /matchMedia\?\.\('\(min-width: 1200px\)'\)/, 'barre développée seulement sur grand écran par défaut');
});

test('transitions d’écran : axe partagé, élément partagé, navigation immobile, mouvement réduit respecté', () => {
  const css = read('src/styles/view-transitions.css');
  assert.match(read('src/styles/index.css'), /@import "\.\/view-transitions\.css";/);
  assert.match(css, /\.editor-heading__title \{ view-transition-name: class-title; \}/);
  for (const name of ['app-tab-bar', 'app-rail', 'app-toasts']) assert.match(css, new RegExp(`view-transition-group\\(${name}\\)`));
  assert.match(css, /html\[data-nav-direction='back'\]::view-transition-new\(root\)/, 'le retour anime dans le sens inverse');
  assert.match(css, /html\[lang='ar'\] \{ --vt-shift: -28px; \}/, 'le sens suit l’écriture arabe');
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
  for (const duration of css.matchAll(/(\d+)ms/g)) assert.ok(Number(duration[1]) <= 300, `durée ${duration[1]} ms ≤ 300 ms`);
  const navigation = read('src/app/navigation/useAppNavigation.ts');
  assert.match(navigation, /runViewTransition\(/);
  assert.match(navigation, /nameClassCardTitle\(classInfo\.id\)/, 'la carte touchée devient le titre du cahier');
  assert.match(read('src/features/dashboard/ClassCard.tsx'), /data-class-id=\{classInfo\.id\}/);
});

test('sans View Transitions (ou hors navigateur), l’écran change immédiatement', () => {
  assert.equal(prefersInstantNavigation(), true);
  let calls = 0;
  runViewTransition(() => { calls += 1; }, { direction: 'back' });
  assert.equal(calls, 1, 'la mise à jour est appliquée de façon synchrone');
});

test('barre d’application de l’éditeur : élévation pilotée par le défilement, avec repli', () => {
  const css = read('src/features/editor/editor-save.css');
  assert.match(css, /@supports \(animation-timeline: scroll\(\)\)/);
  assert.match(css, /animation-timeline: scroll\(root block\);/);
  assert.match(css, /prefers-reduced-motion: no-preference/);
  assert.match(read('src/components/ui/button.tsx'), /active:not-disabled:scale-\[\.97\]/, 'chaque bouton se comprime à la pression');
});
