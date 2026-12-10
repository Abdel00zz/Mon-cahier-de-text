import type { AppConfig, ThemeMode, ThemePalette } from '../types';

/**
 * Les sept thèmes de l'interface. Chacun ne change que les couleurs : les
 * polices suivent l'interface et le style typographique (`contentTypography.ts`).
 * L'ordre est celui du sélecteur dans Réglages › Apparence.
 */
export const THEME_PALETTES: readonly ThemePalette[] = ['albatre', 'ardoise', 'minerale', 'manuscrit', 'nuit', 'epure', 'revision'];
export const DEFAULT_THEME_PALETTE: ThemePalette = 'albatre';

/** Anciens identifiants enregistrés sur les appareils : Atelier (ivoire chaud) a cédé la place à Ardoise. */
const RENAMED: Readonly<Record<string, ThemePalette>> = { atelier: 'ardoise' };

/** Thèmes pensés d'abord pour le sombre : les choisir en mode clair bascule en sombre (le clair reste possible ensuite). */
const DARK_FIRST: ReadonlySet<ThemePalette> = new Set(['nuit']);

export function normalizeThemePalette(value: unknown): ThemePalette {
  if (typeof value !== 'string') return DEFAULT_THEME_PALETTE;
  if ((THEME_PALETTES as readonly string[]).includes(value)) return value as ThemePalette;
  return RENAMED[value] ?? DEFAULT_THEME_PALETTE;
}

/** Ce qu'enregistre un choix de thème : la palette, et le mode sombre si elle est faite pour lui. */
export function paletteSelectionPatch(palette: ThemePalette, currentTheme: ThemeMode | undefined): Partial<AppConfig> {
  return DARK_FIRST.has(palette) && (currentTheme ?? 'light') === 'light' ? { palette, theme: 'dark' } : { palette };
}
