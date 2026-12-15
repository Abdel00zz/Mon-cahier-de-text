/**
 * Profil d'écran : classe l'appareil (téléphone, tablette, portable, bureau,
 * grand écran) et en déduit un facteur de taille de texte CONTINU.
 *
 * Module pur : il ne connaît ni le DOM ni React. Le facteur n'est pas un simple
 * palier — il est interpolé linéairement sur la largeur à l'intérieur de chaque
 * profil, donc deux téléphones de 360 et 430 px n'ont pas le même texte, et le
 * passage d'un profil à l'autre ne produit jamais de saut brutal.
 *
 * Le réglage « Taille du texte » de l'enseignant (`--app-text-density`) reste
 * un multiplicateur indépendant, appliqué PAR-DESSUS ce facteur.
 */
export type ScreenProfile = 'phone' | 'phone-landscape' | 'tablet' | 'laptop' | 'desktop' | 'wide';

interface ScreenInput {
    /** Largeur de mise en page en pixels CSS (hors pinch-zoom). */
    width: number;
    /** Hauteur de mise en page en pixels CSS. */
    height: number;
    /** Pointeur principal tactile (pas un simple écran tactile avec souris). */
    touch: boolean;
}

/** Même seuil que `useDevice` : le téléphone s'arrête à 767 px. */
const PHONE_MAX = 767;
const TABLET_TOUCH_MAX = 1366;
const LAPTOP_MAX = 1599;
const DESKTOP_MAX = 2399;
const LANDSCAPE_PHONE_HEIGHT = 540;

export function classifyScreen({ width, height, touch }: ScreenInput): ScreenProfile {
    if (touch && height <= LANDSCAPE_PHONE_HEIGHT && width > height) return 'phone-landscape';
    if (width <= PHONE_MAX) return 'phone';
    if (touch && width <= TABLET_TOUCH_MAX) return 'tablet';
    if (width < 1024) return 'tablet';
    if (width <= LAPTOP_MAX) return 'laptop';
    if (width <= DESKTOP_MAX) return 'desktop';
    return 'wide';
}

/** Bornes de largeur et facteurs de texte associés (interpolés entre les deux). */
const RANGES: Record<ScreenProfile, { from: number; to: number; min: number; max: number }> = {
    // Écran tenu près des yeux : texte compact, un peu plus généreux sur les grands téléphones.
    'phone': { from: 320, to: 767, min: 0.96, max: 1.04 },
    'phone-landscape': { from: 568, to: 960, min: 0.96, max: 1.02 },
    // Tablette tenue à bout de bras : lecture confortable, légèrement agrandie (+5 %).
    'tablet': { from: 768, to: 1366, min: 1.05, max: 1.11 },
    // Portable : surface dense, texte légèrement resserré.
    'laptop': { from: 1024, to: 1599, min: 0.94, max: 1 },
    // Écran de bureau : distance de lecture plus grande, texte plus large.
    'desktop': { from: 1600, to: 2399, min: 1.04, max: 1.12 },
    // Très grand écran / 4K : texte qui suit la distance.
    'wide': { from: 2400, to: 3840, min: 1.14, max: 1.3 },
};

const round = (value: number) => Math.round(value * 1000) / 1000;

export function screenTextScale(profile: ScreenProfile, width: number): number {
    const { from, to, min, max } = RANGES[profile];
    const progress = Math.min(1, Math.max(0, (width - from) / (to - from)));
    return round(min + (max - min) * progress);
}
