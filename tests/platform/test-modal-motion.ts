import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import postcss from 'postcss';
import { acquireModalLayer } from '../../src/platform/modalStack';

test('a nested form stays above its parent even when an intermediate dialog closes', () => {
  const parent = acquireModalLayer();
  const nested = acquireModalLayer();
  const confirmation = acquireModalLayer();
  assert.ok(parent.layer < nested.layer && nested.layer < confirmation.layer);
  nested.release();
  const last = acquireModalLayer();
  assert.ok(last.layer > confirmation.layer);
  last.release(); confirmation.release(); parent.release();
  parent.release(); // React cleanup and close notification may both run.
  const reopened = acquireModalLayer();
  assert.equal(reopened.layer, 0);
  reopened.release();
});

test('les modales Paramètres et Aide sont des dialogues liquides à taille flexible', () => {
  const settings = readFileSync('src/features/settings/ConfigModal.tsx', 'utf8');
  assert.match(settings, /mobilePresentation="dialog"/, 'les paramètres ne sont plus une feuille');
  assert.doesNotMatch(settings, /hideClose/, 'les paramètres ont la croix de fermeture commune aux modales');
  assert.match(settings, /title=\{inSection \? \(/, 'le titre reste visible dans la barre du haut');
  assert.match(settings, /bottomNavigation=\{mobileNavigation\}/, 'la navigation mobile est intégrée à la fenêtre');
  assert.match(settings, /liquid-modal/, 'la coque des paramètres est en verre');
  const guide = readFileSync('src/features/guide/GuideModal.tsx', 'utf8');
  assert.match(guide, /mobilePresentation="dialog"/, 'l’aide n’est plus une feuille');
  assert.match(guide, /learning-guide-modal/, 'la coque de l’aide garde son identité');
  assert.match(guide, /guide-title/, 'le titre reste visible dans la barre du haut');
  assert.match(guide, /bottomNavigation=\{mobileNavigation\}/, 'la navigation mobile est intégrée à la fenêtre');
  const settingsCss = readFileSync('src/features/settings/settingsModal.css', 'utf8');
  assert.match(settingsCss, /\.settings-modal-frame\.modal-motion-surface \.modal-pro-header \{[^}]*border-bottom:\s*0;/,
    'le filet sous l’en-tête des paramètres est supprimé');
  const guideCss = readFileSync('src/features/guide/guide.css', 'utf8');
  assert.match(guideCss, /\.learning-guide-modal-header\.modal-pro-header \{[^}]*border:\s*0;/,
    'le filet de l’en-tête de l’aide est supprimé');
  const css = readFileSync('src/components/ui/modal-motion.css', 'utf8');
  assert.match(css, /\.modal-motion-surface\.liquid-modal/);
  assert.match(css, /height:\s*fit-content/, 'la hauteur suit le contenu');
  assert.match(css, /background-color:\s*hsl\(var\(--card\)\)/, 'surface opaque, sans couche de verre');
  assert.doesNotMatch(css, /backdrop-filter:\s*blur/, 'aucun flou de fond persistant');
  assert.match(css, /prefers-reduced-transparency: reduce/, 'le verre s’efface si l’utilisateur refuse la transparence');
});

test('les dialogues restent nets : surface opaque, ni liseré irisé ni halo animé', () => {
  const liquid = readFileSync('src/components/ui/liquid-modal.css', 'utf8');
  assert.doesNotMatch(liquid, /conic-gradient|radial-gradient|@keyframes|animation:/, 'aucune couche décorative ni repaint continu');
  assert.match(liquid, /\[data-mobile-presentation="dialog"\]:not\(\[data-modal-alert\]\) \{\s*background-color: hsl\(var\(--card\)\) !important;/, 'surface de dialogue opaque, sans gris du voile');
  assert.match(liquid, /@supports not \(\(backdrop-filter: blur\(1px\)\)/, 'repli opaque sans backdrop-filter');
  assert.match(liquid, /@media \(prefers-reduced-transparency: reduce\)/, 'la transparence réduite coupe le verre');
  const motion = readFileSync('src/components/ui/modal-motion.css', 'utf8');
  assert.doesNotMatch(motion, /rgb\(255 255 255/, 'plus de reflet blanc empilé sur les surfaces');
});

test('les modales partagent un socle unique et les overlays spécialisés rejoignent la pile commune', () => {
  const entry = readFileSync('src/components/ui/modal.tsx', 'utf8');
  assert.match(entry, /return <ModalBottomSheet \{\.\.\.props\} \/>/);

  const pwa = readFileSync('src/features/assistant/PwaInstallModal.tsx', 'utf8');
  assert.match(pwa, /import \{ Modal \} from ['"]@\/components\/ui\/modal['"]/);
  assert.match(pwa, /mobilePresentation="dialog"/);
  assert.doesNotMatch(pwa, /DialogPrimitive\.Root/);

  const command = readFileSync('src/components/ui/CommandPalette.tsx', 'utf8');
  assert.match(command, /acquireModalLayer/);
  assert.match(command, /className="modal-motion-overlay fixed inset-0"/);
  assert.match(command, /command-palette-surface/);

  const core = readFileSync('src/components/ui/modal-bottom-sheet.tsx', 'utf8');
  assert.match(core, /dismissedForOpen/);
  assert.match(core, /disabled=\{closeDisabled \|\| blockDismiss\}/, 'la fermeture reste cohérente avec blockDismiss');
  assert.match(core, /bottomNavigation && <div className="modal-bottom-navigation">/,
    'la navigation est rendue dans la fenêtre et reste accessible dans sa pile de focus');

  const confirm = readFileSync('src/components/ui/confirm-dialog.tsx', 'utf8');
  assert.match(confirm, /data-modal-alert="true"/, 'la confirmation conserve la sémantique AlertDialog compacte');
  assert.match(confirm, /acquireModalLayer/);
});

test('shared modal entry and exit animate only composited properties', () => {
  const css = postcss.parse(readFileSync('src/components/ui/modal-motion.css', 'utf8'));
  let keyframes = 0;
  css.walkAtRules('keyframes', rule => {
    keyframes++;
    rule.walkDecls(decl => assert.ok(['opacity', 'transform'].includes(decl.prop), `${rule.params}: ${decl.prop}`));
  });
  assert.ok(keyframes > 0);
  assert.match(css.toString(), /prefers-reduced-motion: reduce/);
  assert.match(css.toString(), /command-palette-surface\[data-state="open"\]/);
  assert.match(css.toString(), /prefers-reduced-transparency: reduce/);
});

test('gabarit commun des fenêtres : mesures partagées, croix discrète, segmenté unique', () => {
  const tokens = readFileSync('src/styles/modal-premium-tokens.css', 'utf8');
  for (const token of ['--modal-radius', '--modal-header-h', '--modal-btn-h', '--modal-btn-radius', '--segment-thumb', '--segment-track'])
    assert.match(tokens, new RegExp(`${token}:`), `jeton ${token}`);
  assert.match(tokens, /--modal-close-size: 30px;/, 'disque de fermeture de 30 px');

  const motion = readFileSync('src/components/ui/modal-motion.css', 'utf8');
  assert.match(motion, /\.dialog-close \{[^}]*width: var\(--touch-min, 44px\)/, 'cible tactile de 44 px autour de la croix');
  assert.doesNotMatch(motion, /rotate\(90deg\)/, 'la croix ne tourne plus au survol');
  assert.match(motion, /border-radius: var\(--modal-radius, 16px\)/, 'rayon des dialogues issu du jeton');
  assert.match(motion, /\.modal-actions__primary \{ order: 99; \}/, 'action principale à la fin, côté pouce');

  const tabs = readFileSync('src/components/ui/tabs.tsx', 'utf8');
  assert.match(tabs, /segmented: ""/, 'variante segmentée des onglets');
  const controls = readFileSync('src/components/ui/paper-controls.css', 'utf8');
  assert.match(controls, /\[data-variant='segmented'\]::before/, 'une seule pastille glissante');
  assert.match(controls, /\[data-variant='segmented'\] > \[data-slot='tabs-trigger'\]\[data-state='active'\] \{[^}]*background: transparent;[^}]*box-shadow: none;/,
    'l’onglet actif ne dessine pas de seconde pastille');
  assert.match(controls, /:dir\(rtl\)::before/, 'la pastille glisse dans le bon sens en arabe');

  const button = readFileSync('src/components/ui/button.tsx', 'utf8');
  assert.match(button, /modal: "h-11/, 'taille de bouton de fenêtre');
  assert.match(button, /tinted:/, 'variante teintée pour l’action secondaire');

  const dialog = readFileSync('src/components/ui/dialog.tsx', 'utf8');
  assert.doesNotMatch(dialog, />Close</, 'plus de libellé anglais codé en dur');
  assert.doesNotMatch(dialog, /right-4/, 'croix positionnée en propriété logique (RTL)');
});

test('mouvement calme : un seul moteur de feuille, ni rebond ni halo qui pulse, moins de 300 ms', () => {
  assert.doesNotMatch(readFileSync('package.json', 'utf8'), /"vaul"/);
  const print = readFileSync('src/features/editor/modals/PrintModal.tsx', 'utf8');
  assert.match(print, /<Modal\b/, 'l’impression passe par la fenêtre commune');
  assert.match(print, /blockDismiss=\{isPrinting\}/, 'pas de fermeture pendant la préparation');
  const motion = readFileSync('src/components/ui/modal-motion.css', 'utf8');
  assert.doesNotMatch(motion, /infinite/, 'aucune animation sans fin');
  const curves = [...readFileSync('src/styles/modal-premium-tokens.css', 'utf8').matchAll(/--modal-spring-smooth:\s*cubic-bezier\(([^)]+)\)/g)];
  assert.ok(curves.length > 0);
  for (const [, points] of curves) assert.ok(points.split(',').map(Number).every(value => value >= 0 && value <= 1), 'courbe sans dépassement');
  const sheet = readFileSync('src/components/ui/modal-bottom-sheet.tsx', 'utf8');
  const durations = [...sheet.matchAll(/const SHEET_(?:IN|OUT)\b[^\n]*duration: (\.?\d*\.?\d+)/g)].map(match => Number(match[1]));
  assert.equal(durations.length, 2);
  assert.ok(durations.every(value => value >= .15 && value <= .3), durations.join(', '));
  assert.match(sheet, /\{swipeFromBody \? <Sheet\.Content/, 'la lecture du défilement au montage est réservée aux feuilles tirées par le corps');
});

test('une feuille refermée aussitôt ouverte ne reste jamais bloquée à l’écran', () => {
  const sheet = readFileSync('src/components/ui/modal-bottom-sheet.tsx', 'utf8');
  // La bibliothèque attend 50 ms (`waitForElement`) avant d'animer l'ouverture : la fermeture doit passer après.
  const library = readFileSync('node_modules/react-modal-sheet/dist/index.mjs', 'utf8');
  const poll = Number(library.match(/waitForElement\(className, interval = (\d+)/)?.[1]);
  const wait = Number(sheet.match(/const OPENING_START = (\d+);/)?.[1]);
  assert.ok(poll > 0 && wait > poll, `délai ${wait} ms, attente de la bibliothèque ${poll} ms`);
  assert.match(sheet, /isOpen=\{present\} onOpenStart=\{onOpenStart\}/);
});
