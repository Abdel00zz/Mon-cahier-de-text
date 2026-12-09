import type { ContentTypography } from '../types';

/** Les quatre familles d'un style : titres et corps, en latin et en arabe. */
export interface ContentTypographyFamilies {
  latinDisplay: string;
  latinBody: string;
  arabicDisplay: string;
  arabicBody: string;
}

/**
 * Les six styles typographiques du contenu (cahier, tableau, documents,
 * impression). L'interface garde ses polices fixes ; les piles CSS
 * correspondantes vivent dans `styles/typography.css` (`data-typography`).
 * L'ordre est celui du sélecteur dans Réglages › Apparence.
 */
export const CONTENT_TYPOGRAPHY_FAMILIES: Readonly<Record<ContentTypography, ContentTypographyFamilies>> = {
  'jakarta-inter': { latinDisplay: 'Plus Jakarta Sans', latinBody: 'Inter', arabicDisplay: 'Alexandria', arabicBody: 'IBM Plex Sans Arabic' },
  fira: { latinDisplay: 'Fira Sans', latinBody: 'Fira Sans', arabicDisplay: 'Cairo', arabicBody: 'IBM Plex Sans Arabic' },
  'jakarta-dm': { latinDisplay: 'Plus Jakarta Sans', latinBody: 'DM Sans', arabicDisplay: 'Readex Pro', arabicBody: 'IBM Plex Sans Arabic' },
  'outfit-manrope': { latinDisplay: 'Outfit', latinBody: 'Manrope', arabicDisplay: 'Alexandria', arabicBody: 'Cairo' },
  editorial: { latinDisplay: 'Source Serif 4', latinBody: 'Source Sans 3', arabicDisplay: 'Cairo', arabicBody: 'IBM Plex Sans Arabic' },
  geist: { latinDisplay: 'Geist', latinBody: 'Inter', arabicDisplay: 'Alexandria', arabicBody: 'Readex Pro' },
};

export const CONTENT_TYPOGRAPHIES = Object.keys(CONTENT_TYPOGRAPHY_FAMILIES) as readonly ContentTypography[];
export const DEFAULT_CONTENT_TYPOGRAPHY: ContentTypography = 'jakarta-inter';

export function normalizeContentTypography(value: unknown): ContentTypography {
  return (CONTENT_TYPOGRAPHIES as readonly unknown[]).includes(value)
    ? value as ContentTypography
    : DEFAULT_CONTENT_TYPOGRAPHY;
}

/** Style actif, tel que `useTheme` (ou le script de démarrage) l'a posé sur <html>. */
export function activeContentTypography(): ContentTypography {
  return normalizeContentTypography(typeof document === 'undefined' ? undefined : document.documentElement?.dataset?.typography);
}

/**
 * Faces à charger avant de mesurer ou d'afficher le contenu : titres (600) et
 * corps (400) dans chaque écriture, avec un échantillon qui force la bonne
 * plage Unicode. `size` suit l'usage : 16px à l'écran, 10pt sur papier.
 */
export function contentFontRequests(style: ContentTypography, size = '16px'): Array<{ descriptor: string; sample: string }> {
  const { latinDisplay, latinBody, arabicDisplay, arabicBody } = CONTENT_TYPOGRAPHY_FAMILIES[style];
  return [
    { descriptor: `600 ${size} "${latinDisplay}"`, sample: 'Chapitre' },
    { descriptor: `400 ${size} "${latinBody}"`, sample: 'Cours Équation' },
    { descriptor: `600 ${size} "${arabicDisplay}"`, sample: 'الدرس' },
    { descriptor: `400 ${size} "${arabicBody}"`, sample: 'دفتر' },
    { descriptor: `500 ${size} "JetBrains Mono"`, sample: 'DÉF 12' },
  ];
}
