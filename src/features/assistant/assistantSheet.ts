/** Sur téléphone, le compagnon s'ouvre en feuille au bas de l'écran, sous le pouce. */
const PHONE = '(max-width: 639px), (max-height: 480px) and (pointer: coarse)';
const CLOSE_DISTANCE = 90;

/** La feuille vit dans la couche supérieure du navigateur ; sans elle, la bulle ancrée prend le relais. */
export const opensAsSheet = (panel: HTMLElement): boolean =>
  typeof panel.showPopover === 'function' && panel.ownerDocument.defaultView?.matchMedia?.(PHONE).matches === true;

/** Le doigt qui ferme la feuille ne doit pas ouvrir la classe posée dessous. */
function swallowNextClick(doc: Document): void {
  const stop = (event: Event) => { event.preventDefault(); event.stopPropagation(); done(); };
  const done = () => { clearTimeout(timer); doc.removeEventListener('click', stop, { capture: true }); };
  const timer = setTimeout(done, 500);
  doc.addEventListener('click', stop, { capture: true });
}

export function attachAssistantSheet(panel: HTMLElement, close: (restoreFocus?: boolean) => void): () => void {
  const doc = panel.ownerDocument;
  const view = doc.defaultView!;
  const viewport = view.visualViewport;
  const still = view.matchMedia('(prefers-reduced-motion: reduce)').matches;
  panel.dataset.mode = 'sheet';
  panel.setAttribute('popover', 'manual');
  panel.showPopover();

  // Le clavier réduit la zone visible sans déplacer la page : la feuille se pose au-dessus.
  const fit = () => {
    const height = viewport?.height ?? view.innerHeight;
    const lift = Math.max(0, view.innerHeight - height - (viewport?.offsetTop ?? 0));
    panel.style.setProperty('--assistant-visible', `${Math.round(height)}px`);
    panel.style.setProperty('--assistant-lift', `${Math.round(lift)}px`);
  };
  fit();
  viewport?.addEventListener('resize', fit);
  viewport?.addEventListener('scroll', fit);

  const outside = (event: Event) => {
    if (panel.contains(event.target as Node)) return;
    swallowNextClick(doc);
    close();
  };
  doc.addEventListener('pointerdown', outside, { capture: true });

  let origin: number | undefined;
  let shift = 0;
  const start = (event: PointerEvent) => {
    const target = event.target as Element;
    if (!event.isPrimary || !target.closest('[data-assistant-grip]') || target.closest('button')) return;
    origin = event.clientY; shift = 0;
    panel.setPointerCapture(event.pointerId);
  };
  const move = (event: PointerEvent) => {
    if (origin === undefined) return;
    shift = Math.max(0, event.clientY - origin);
    panel.style.translate = `0 ${shift}px`;
  };
  const end = (event: PointerEvent) => {
    if (origin === undefined) return;
    origin = undefined;
    if (event.type === 'pointerup' && shift > CLOSE_DISTANCE) { close(true); return; }
    const from = shift;
    panel.style.removeProperty('translate');
    if (from && !still) panel.animate({ translate: [`0 ${from}px`, '0 0'] }, { duration: 200, easing: 'cubic-bezier(.22, 1, .36, 1)' });
  };
  panel.addEventListener('pointerdown', start);
  panel.addEventListener('pointermove', move);
  panel.addEventListener('pointerup', end);
  panel.addEventListener('pointercancel', end);

  return () => {
    viewport?.removeEventListener('resize', fit);
    viewport?.removeEventListener('scroll', fit);
    doc.removeEventListener('pointerdown', outside, { capture: true });
    panel.removeEventListener('pointerdown', start);
    panel.removeEventListener('pointermove', move);
    panel.removeEventListener('pointerup', end);
    panel.removeEventListener('pointercancel', end);
    if (panel.matches(':popover-open')) panel.hidePopover();
    panel.removeAttribute('popover');
    for (const name of ['translate', '--assistant-visible', '--assistant-lift']) panel.style.removeProperty(name);
    delete panel.dataset.mode;
  };
}
