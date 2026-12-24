import assert from 'node:assert/strict';
import test from 'node:test';
import { assistantPlacement, assistantPushOffset, attachAssistantPlacement } from '../../src/features/assistant/assistantPlacement';

test('la bulle reste dans le téléphone/tablette, en FR et AR, avec zoom ou clavier ouvert', () => {
  for (const viewport of [
    { left: 0, top: 0, width: 320, height: 640 },
    { left: 0, top: 0, width: 360, height: 280 },
    { left: 0, top: 0, width: 768, height: 1024 },
    { left: 0, top: 0, width: 1024, height: 600 },
    { left: 60, top: 40, width: 220, height: 300 },
  ]) for (const rtl of [false, true]) for (const bottom of [false, true]) {
    const anchor = { left: rtl ? viewport.left + 16 : viewport.left + viewport.width - 60,
      top: bottom ? viewport.top + viewport.height - 64 : viewport.top + 16, width: 44, height: 44 };
    const panel = { width: 320, height: 260 };
    const placed = assistantPlacement(anchor, panel, viewport, rtl);
    const x = anchor.left + placed.left;
    const y = anchor.top + placed.top;
    assert.ok(x >= viewport.left + 12);
    assert.ok(x + Math.min(panel.width, placed.maxWidth) <= viewport.left + viewport.width - 12);
    assert.ok(y >= viewport.top + 12);
    assert.ok(y + Math.min(panel.height, placed.maxHeight) <= viewport.top + viewport.height - 12);
    assert.equal(placed.side, bottom ? 'above' : 'below');
  }
});

test('placement : un seul calcul par image et aucun observateur actif après fermeture', () => {
  const frames = new Map<number, FrameRequestCallback>();
  let serial = 0;
  const viewport = Object.assign(new EventTarget(), { offsetLeft: 0, offsetTop: 0, width: 360, height: 640 });
  const view = Object.assign(new EventTarget(), {
    visualViewport: viewport, innerWidth: 360, innerHeight: 640,
    requestAnimationFrame: (callback: FrameRequestCallback) => { frames.set(++serial, callback); return serial; },
    cancelAnimationFrame: (id: number) => frames.delete(id),
  });
  let reads = 0;
  let cleared = 0;
  let push = '';
  let tabs: { getBoundingClientRect: () => { top: number; height: number } } | null = null;
  let card = { left: 0, right: 360 };
  const flow = { querySelectorAll: () => [{ getBoundingClientRect: () => card }], getBoundingClientRect: () => ({ top: 300 }), style: {
    setProperty: (_: string, value: string) => { push = value; }, removeProperty: () => { push = ''; },
  } };
  const anchor = { closest: () => ({ querySelector: () => flow }), ownerDocument: { defaultView: view, querySelector: () => tabs }, dir: 'rtl', getBoundingClientRect: () => {
    reads++; return { left: 16, top: 200, width: 44, height: 44 };
  } } as unknown as HTMLElement;
  const style = { setProperty: () => {}, left: '', top: '', maxWidth: '', maxHeight: '', removeProperty: () => { cleared++; } };
  const panel = { offsetWidth: 300, offsetHeight: 200, style, dataset: {} } as unknown as HTMLElement;
  const dispose = attachAssistantPlacement(anchor, panel);
  assert.equal(reads, 1);
  assert.equal(push, '164px', 'cards clear the actual bottom of the open panel');
  card = { left: -400, right: 0 };
  view.dispatchEvent(new Event('scroll'));
  const beside = [...frames.values()][0]; frames.clear(); beside(8);
  assert.equal(push, '0px', 'cards beside the panel stay where they are');
  tabs = { getBoundingClientRect: () => ({ top: 576, height: 64 }) };
  view.dispatchEvent(new Event('scroll'));
  const covered = [...frames.values()][0]; frames.clear(); covered(12);
  assert.equal(style.maxHeight, '312px', 'the panel stops above the phone tab bar (576 − 12 − 252)');
  tabs = null;
  viewport.height = 300;
  viewport.dispatchEvent(new Event('resize'));
  view.dispatchEvent(new Event('resize'));
  view.dispatchEvent(new Event('scroll'));
  assert.equal(frames.size, 1);
  const callback = [...frames.values()][0]; frames.clear(); callback(16);
  assert.equal(reads, 4);
  assert.equal(panel.dataset.placement, 'above');
  assert.equal(push, '0px', 'no downward shift when the panel fits above the bot');
  view.dispatchEvent(new Event('scroll'));
  dispose();
  assert.equal(frames.size, 0);
  assert.equal(cleared, 4);
  assert.equal(push, '', 'closing restores the original document flow');
  view.dispatchEvent(new Event('resize'));
  viewport.dispatchEvent(new Event('scroll'));
  assert.equal(frames.size, 0);
});


test('the class flow moves only by the panel overlap, without cumulative drift', () => {
  assert.equal(assistantPushOffset(300, 140, 'below'), 172);
  assert.equal(assistantPushOffset(300, 140, 'below'), 172);
  assert.equal(assistantPushOffset(120, 140, 'below'), 0);
  assert.equal(assistantPushOffset(300, 140, 'above'), 0);
});
