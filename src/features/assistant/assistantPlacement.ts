/** The flow host stays untransformed, so repeated measurements never accumulate offsets. */
export const assistantPushOffset = (panelBottom: number, flowTop: number, side: string): number =>
  side === 'bottom' || side === 'below' ? Math.max(0, Math.ceil(panelBottom - flowTop + 12)) : 0;

/** Measures Radix PopoverContent while open and pushes the dashboard flow down without overlap. */
export function attachAssistantPushOffset(anchor: HTMLElement, panel: HTMLElement): () => void {
  const view = anchor.ownerDocument.defaultView;
  if (!view) return () => {};
  const flow = anchor.closest?.('[data-dashboard-main]')?.querySelector<HTMLElement>('[data-assistant-flow]');
  if (!flow) return () => {};

  let frame: number | undefined;
  const update = () => {
    frame = undefined;
    const side = panel.dataset.side ?? 'bottom';
    const panelBottom = panel.getBoundingClientRect().bottom;
    const flowTop = flow.getBoundingClientRect().top;
    flow.style.setProperty('--assistant-push-offset', `${assistantPushOffset(panelBottom, flowTop, side)}px`);
  };
  const schedule = () => {
    frame ??= view.requestAnimationFrame(update);
  };

  const observer = typeof view.ResizeObserver === 'function' ? new view.ResizeObserver(schedule) : undefined;
  observer?.observe(panel);
  observer?.observe(anchor);
  observer?.observe(flow);

  const mutation = typeof view.MutationObserver === 'function'
    ? new view.MutationObserver(schedule)
    : undefined;
  mutation?.observe(panel, { attributes: true, attributeFilter: ['data-side', 'style'] });

  const options = { passive: true, capture: true };
  view.addEventListener('scroll', schedule, options);
  view.addEventListener('resize', schedule, options);
  view.visualViewport?.addEventListener('resize', schedule, options);
  view.visualViewport?.addEventListener('scroll', schedule, options);
  schedule();

  return () => {
    if (frame !== undefined) view.cancelAnimationFrame(frame);
    observer?.disconnect();
    mutation?.disconnect();
    view.removeEventListener('scroll', schedule, options);
    view.removeEventListener('resize', schedule, options);
    view.visualViewport?.removeEventListener('resize', schedule, options);
    view.visualViewport?.removeEventListener('scroll', schedule, options);
    flow.style.removeProperty('--assistant-push-offset');
  };
}
