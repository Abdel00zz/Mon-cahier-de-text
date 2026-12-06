export function readThemeBackground(): string {
  if (typeof document === 'undefined') return '#faf9f8';
  const root = document.documentElement;
  const isDark = root.classList.contains('dark');
  try {
    const computed = window.getComputedStyle(root).backgroundColor;
    if (computed && computed !== 'rgba(0, 0, 0, 0)' && computed !== 'transparent') {
      return computed;
    }
  } catch {
    // Fallback to theme palette constants.
  }
  return isDark ? '#121214' : '#faf9f8';
}
