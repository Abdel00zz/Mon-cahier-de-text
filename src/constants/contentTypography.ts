import type { ContentTypography } from '../types';

/** Les quatre familles d'un style : titres et corps, en latin et en arabe. */
export interface ContentTypographyFamilies {
  latinDisplay: string;
  latinBody: string;
  arabicDisplay: string;
  arabicBody: string;
}

/**
 * Les huit styles typographiques du contenu (cahier, tableau, documents,
 * impression). L'interface garde ses polices fixes ; les piles CSS
 * correspondantes vivent dans `styles/typography.css` (`data-typography`).
 * L'ordre est celui du sélecteur dans Réglages › Apparence.
 */
export const CONTENT_TYPOGRAPHY_FAMILIES: Readonly<Record<ContentTypography, ContentTypographyFamilies>> = {
  // « Registre » : la maquette « tableau éditorial » — tout le contenu en
  // Source Serif 4 (titres et texte), arabe en IBM Plex Sans Arabic ; à
  // l'écran, les repères (sigles, dates, A / 1) passent en Inter.
  registre: { latinDisplay: 'Source Serif 4', latinBody: 'Source Serif 4', arabicDisplay: 'IBM Plex Sans Arabic', arabicBody: 'IBM Plex Sans Arabic' },
  // « Atelier » : la voix de la maquette atelier éditorial — titres en
  // Fraunces (empattements, tailles optiques), texte en Plus Jakarta Sans,
  // arabe en IBM Plex Sans Arabic.
  atelier: { latinDisplay: 'Fraunces', latinBody: 'Plus Jakarta Sans', arabicDisplay: 'IBM Plex Sans Arabic', arabicBody: 'IBM Plex Sans Arabic' },
  'jakarta-inter': { latinDisplay: 'Plus Jakarta Sans', latinBody: 'Inter', arabicDisplay: 'Alexandria', arabicBody: 'IBM Plex Sans Arabic' },
  fira: { latinDisplay: 'Fira Sans', latinBody: 'Fira Sans', arabicDisplay: 'Cairo', arabicBody: 'IBM Plex Sans Arabic' },
  'jakarta-dm': { latinDisplay: 'Plus Jakarta Sans', latinBody: 'DM Sans', arabicDisplay: 'Readex Pro', arabicBody: 'IBM Plex Sans Arabic' },
  'outfit-manrope': { latinDisplay: 'Outfit', latinBody: 'Manrope', arabicDisplay: 'Alexandria', arabicBody: 'Cairo' },
  editorial: { latinDisplay: 'Source Serif 4', latinBody: 'Source Sans 3', arabicDisplay: 'Cairo', arabicBody: 'IBM Plex Sans Arabic' },
  geist: { latinDisplay: 'Geist', latinBody: 'Inter', arabicDisplay: 'Alexandria', arabicBody: 'Readex Pro' },
};

export const CONTENT_TYPOGRAPHIES = Object.keys(CONTENT_TYPOGRAPHY_FAMILIES) as readonly ContentTypography[];
export const DEFAULT_CONTENT_TYPOGRAPHY: ContentTypography = 'registre';

export function normalizeContentTypography(value: unknown): ContentTypography {
  return (CONTENT_TYPOGRAPHIES as readonly unknown[]).includes(value)
    ? value as ContentTypography
    : DEFAULT_CONTENT_TYPOGRAPHY;
}

/** Style actif, tel que `useTheme` (ou le script de démarrage) l'a posé sur <html>. */
export function activeContentTypography(): ContentTypography {
  return normalizeContentTypography(typeof document === 'undefined' ? undefined : document.documentElement?.dataset?.typography);
}

/** Familles déjà statiques : elles servent telles quelles sur le papier. */
const STATIC_FAMILIES: ReadonlySet<string> = new Set(['Fira Sans', 'IBM Plex Sans Arabic']);

/**
 * Nom de la famille utilisée sur le papier : l'instance statique « … Print »
 * (`styles/printFonts.css`), que Chrome intègre au PDF en vraie police
 * TrueType, là où une police variable devient un dessin Type 3.
 */
export function printFamily(family: string): string {
  return STATIC_FAMILIES.has(family) ? family : `${family} Print`;
}

/**
 * Faces à charger avant de mesurer ou d'afficher le contenu : titres (600) et
 * corps (400) dans chaque écriture, avec un échantillon qui force la bonne
 * plage Unicode. `size` suit l'usage : 16px à l'écran, 10pt sur papier, où
 * `print` demande les instances statiques du PDF.
 */
export function contentFontRequests(style: ContentTypography, size = '16px', { print = false } = {}): Array<{ descriptor: string; sample: string }> {
  const name = print ? printFamily : (family: string) => family;
  const { latinDisplay, latinBody, arabicDisplay, arabicBody } = Object.fromEntries(
    Object.entries(CONTENT_TYPOGRAPHY_FAMILIES[style]).map(([role, family]) => [role, name(family)]),
  ) as unknown as ContentTypographyFamilies;
  return [
    { descriptor: `600 ${size} "${latinDisplay}"`, sample: 'Chapitre' },
    { descriptor: `400 ${size} "${latinBody}"`, sample: 'Cours Équation' },
    { descriptor: `600 ${size} "${arabicDisplay}"`, sample: 'الدرس' },
    { descriptor: `400 ${size} "${arabicBody}"`, sample: 'دفتر' },
    { descriptor: `500 ${size} "${name('JetBrains Mono')}"`, sample: 'DÉF 12' },
    // Pied de page `@page` (« Page n », « الصفحة n ») : une boîte de marge ne
    // déclenche jamais elle-même le chargement de sa police, qui resterait
    // invisible. On charge donc ses faces, absentes du corps du document.
    ...(print ? [
      { descriptor: `400 8pt "${name('JetBrains Mono')}"`, sample: 'Page 0123456789' },
      { descriptor: '400 8pt "IBM Plex Sans Arabic"', sample: 'الصفحة' },
    ] : []),
  ];
}
