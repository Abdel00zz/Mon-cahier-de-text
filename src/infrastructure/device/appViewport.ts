export function initAppViewport(): () => void {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return () => {};
  }

  let frameId: number | null = null;

  const applyViewport = () => {
    frameId = null;
    const vv = window.visualViewport;
    const height = vv ? vv.height : window.innerHeight;
    const offsetTop = vv ? vv.offsetTop : 0;
    const rootStyle = document.documentElement.style;
    rootStyle.setProperty('--app-viewport-height', `${Math.max(0, Math.round(height))}px`);
    rootStyle.setProperty('--app-viewport-offset-top', `${Math.max(0, Math.round(offsetTop))}px`);
  };

  const scheduleUpdate = () => {
    if (frameId !== null) return;
    frameId = window.requestAnimationFrame(applyViewport);
  };

  applyViewport();
  window.addEventListener('resize', scheduleUpdate, { passive: true });
  window.addEventListener('orientationchange', scheduleUpdate, { passive: true });
  window.visualViewport?.addEventListener('resize', scheduleUpdate, { passive: true });
  window.visualViewport?.addEventListener('scroll', scheduleUpdate, { passive: true });

  return () => {
    if (frameId !== null) window.cancelAnimationFrame(frameId);
    window.removeEventListener('resize', scheduleUpdate);
    window.removeEventListener('orientationchange', scheduleUpdate);
    window.visualViewport?.removeEventListener('resize', scheduleUpdate);
    window.visualViewport?.removeEventListener('scroll', scheduleUpdate);
  };
}
