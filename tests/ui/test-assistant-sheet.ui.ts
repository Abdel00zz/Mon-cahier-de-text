import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { attachAssistantSheet, opensAsSheet } from '../../src/features/assistant/assistantSheet';

function setup(phone = true) {
  const viewport = Object.assign(new EventTarget(), { height: 640, offsetTop: 0 });
  const view = { innerHeight: 640, visualViewport: viewport, matchMedia: (query: string) => ({ matches: query.includes('reduced-motion') ? false : phone }) };
  const doc = Object.assign(new EventTarget(), { defaultView: view });
  const vars = new Map<string, string>();
  const attributes = new Set<string>();
  let shown = false;
  const panel = Object.assign(new EventTarget(), {
    ownerDocument: doc, dataset: {} as Record<string, string>,
    style: { translate: '', setProperty: (k: string, v: string) => vars.set(k, v), removeProperty: (k: string) => vars.delete(k) },
    setAttribute: (name: string) => attributes.add(name), removeAttribute: (name: string) => attributes.delete(name),
    showPopover: () => { shown = true; }, hidePopover: () => { shown = false; }, matches: () => shown,
    contains: (node: unknown) => node === panel, setPointerCapture: () => {}, animate: () => {},
  });
  const pointer = (type: string, clientY: number, inside = true) => {
    const event = Object.assign(new Event(type), { clientY, isPrimary: true, pointerId: 1 });
    Object.defineProperty(event, 'target', { value: { closest: (query: string) => inside && query === '[data-assistant-grip]' ? {} : null } });
    panel.dispatchEvent(event);
  };
  return { panel: panel as unknown as HTMLElement, doc, viewport, vars, attributes, pointer, shown: () => shown };
}

test('feuille : réservée au téléphone, et à un navigateur qui sait la porter au premier plan', () => {
  assert.equal(opensAsSheet(setup().panel), true);
  assert.equal(opensAsSheet(setup(false).panel), false);
  const old = setup(); (old.panel as { showPopover?: unknown }).showPopover = undefined;
  assert.equal(opensAsSheet(old.panel), false, 'ancien navigateur : la bulle ancrée reste');
});

test('feuille : elle se pose au-dessus du clavier et ne laisse aucune trace après fermeture', () => {
  const sheet = setup();
  const dispose = attachAssistantSheet(sheet.panel, () => {});
  assert.equal(sheet.shown(), true);
  sheet.viewport.height = 380; sheet.viewport.dispatchEvent(new Event('resize'));
  assert.equal(sheet.vars.get('--assistant-lift'), '260px');
  assert.equal(sheet.vars.get('--assistant-visible'), '380px');
  dispose();
  assert.deepEqual([sheet.shown(), sheet.vars.size, sheet.attributes.size, Object.keys(sheet.panel.dataset).length], [false, 0, 0, 0]);
});

test('feuille : un glissement net la ferme, un petit mouvement ou le contenu non', () => {
  const sheet = setup();
  let closed = 0;
  attachAssistantSheet(sheet.panel, () => { closed++; });
  sheet.pointer('pointerdown', 100); sheet.pointer('pointermove', 130); sheet.pointer('pointerup', 130);
  assert.equal(closed, 0);
  sheet.pointer('pointerdown', 100, false); sheet.pointer('pointermove', 300); sheet.pointer('pointerup', 300);
  assert.equal(closed, 0, 'faire défiler le contenu ne ferme pas');
  sheet.pointer('pointerdown', 100); sheet.pointer('pointermove', 240); sheet.pointer('pointerup', 240);
  assert.equal(closed, 1);
});

test('feuille : toucher à côté ferme sans activer ce qui se trouve dessous', () => {
  const sheet = setup();
  let closed = 0;
  attachAssistantSheet(sheet.panel, () => { closed++; });
  sheet.doc.dispatchEvent(new Event('pointerdown'));
  const click = new Event('click', { cancelable: true });
  sheet.doc.dispatchEvent(click);
  assert.deepEqual([closed, click.defaultPrevented], [1, true]);
  const next = new Event('click', { cancelable: true });
  sheet.doc.dispatchEvent(next);
  assert.equal(next.defaultPrevented, false, 'seul ce toucher est retenu');
});

test('fermeture et retour partagent un seul bouton rond de 44 px, sans croix native en double', () => {
  const css = readFileSync('src/features/assistant/companion.css', 'utf8');
  assert.match(css, /\.assistant-panel__round \{[^}]*inline-size: 44px; block-size: 44px/u);
  assert.match(css, /::-webkit-search-cancel-button \{ display: none; \}/u);
});
