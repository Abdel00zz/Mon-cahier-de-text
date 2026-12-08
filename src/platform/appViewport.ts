export function initAppViewport(): () => void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return () => {};

  const update = () => {
    const vv = window.visualViewport;
    const height = vv ? vv.height : window.innerHeight;
    const offsetTop = vv ? vv.offsetTop : 0;
    document.documentElement.style.setProperty('--app-viewport-height', `${Math.round(height)}px`);
    document.documentElement.style.setProperty('--app-viewport-offset-top', `${Math.round(offsetTop)}px`);
  };

  update();
  window.addEventListener('resize', update, { passive: true });
  window.visualViewport?.addEventListener('resize', update, { passive: true });
  window.visualViewport?.addEventListener('scroll', update, { passive: true });

  return () => {
    window.removeEventListener('resize', update);
    window.visualViewport?.removeEventListener('resize', update);
    window.visualViewport?.removeEventListener('scroll', update);
  };
}
