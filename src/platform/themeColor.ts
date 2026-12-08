const BACKGROUNDS: Record<string, [string, string]> = {
  ardoise: ['#f6f7f9', '#0c0f17'],
  minerale: ['#f6f8f9', '#13181b'],
  manuscrit: ['#f8f6f2', '#14171f'],
  nuit: ['#f6f7f9', '#0d111c'],
  epure: ['#f7f7f8', '#131416'],
  revision: ['#f6f5fa', '#13101e'],
};

export function readThemeBackground(): string {
  if (typeof document === 'undefined') return '#f6f7f9';
  const root = document.documentElement;
  const palette = root.dataset.palette || 'ardoise';
  const isDark = root.classList.contains('dark');
  const pair = BACKGROUNDS[palette] ?? BACKGROUNDS.ardoise;
  return pair[isDark ? 1 : 0];
}
