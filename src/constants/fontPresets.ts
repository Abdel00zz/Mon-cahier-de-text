import type { FontPreset } from '../types';

export interface FontPresetMeta {
  id: FontPreset;
  latinPair: string;
  arabicPair: string;
  latinDisplay: string;
  latinBody: string;
  arabicDisplay: string;
  arabicBody: string;
  mono: string;
  sampleFr: string;
  sampleAr: string;
}

/**
 * Collection typographique moderne et cohérente (embarquée hors ligne via Fontsource).
 * Chaque preset associe une police de titres expressive, une police de corps haute
 * lisibilité, une contrepartie arabe équilibrée et une police monospace tabulaire
 * (JetBrains Mono) pour les horaires, dates et compteurs.
 */
export const FONT_PRESET_LIST: readonly FontPresetMeta[] = [
  {
    id: 'inter-fira',
    latinPair: 'Plus Jakarta Sans · Inter',
    arabicPair: 'Alexandria · IBM Plex Arabic',
    latinDisplay: "'Plus Jakarta Sans Variable', 'Plus Jakarta Sans', 'Inter Variable', system-ui, sans-serif",
    latinBody: "'Inter Variable', 'Inter', 'Fira Sans', system-ui, -apple-system, sans-serif",
    arabicDisplay: "'Alexandria Variable', 'Alexandria', 'IBM Plex Sans Arabic', system-ui, sans-serif",
    arabicBody: "'IBM Plex Sans Arabic', 'Alexandria Variable', system-ui, sans-serif",
    mono: "'JetBrains Mono Variable', 'JetBrains Mono', ui-monospace, monospace",
    sampleFr: 'Séance 04 · Fonctions linéaires',
    sampleAr: 'الحصة 04 · الدوال الخطية',
  },
  {
    id: 'fira-humanist',
    latinPair: 'Fira Sans · Fira Sans',
    arabicPair: 'Cairo · IBM Plex Arabic',
    latinDisplay: "'Fira Sans', 'Inter Variable', system-ui, sans-serif",
    latinBody: "'Fira Sans', 'Inter Variable', system-ui, sans-serif",
    arabicDisplay: "'Cairo Variable', 'Cairo', 'IBM Plex Sans Arabic', system-ui, sans-serif",
    arabicBody: "'IBM Plex Sans Arabic', 'Cairo Variable', system-ui, sans-serif",
    mono: "'JetBrains Mono Variable', 'JetBrains Mono', ui-monospace, monospace",
    sampleFr: 'Emploi du temps · 08:30–10:30',
    sampleAr: 'استعمال الزمن · 08:30–10:30',
  },
  {
    id: 'jakarta-dm',
    latinPair: 'Plus Jakarta Sans · DM Sans',
    arabicPair: 'Readex Pro · IBM Plex Arabic',
    latinDisplay: "'Plus Jakarta Sans Variable', 'Plus Jakarta Sans', system-ui, sans-serif",
    latinBody: "'DM Sans Variable', 'DM Sans', 'Inter Variable', system-ui, sans-serif",
    arabicDisplay: "'Readex Pro Variable', 'Readex Pro', 'Alexandria Variable', system-ui, sans-serif",
    arabicBody: "'IBM Plex Sans Arabic', 'Readex Pro Variable', system-ui, sans-serif",
    mono: "'JetBrains Mono Variable', 'JetBrains Mono', ui-monospace, monospace",
    sampleFr: 'Progression annuelle · 68 %',
    sampleAr: 'التقدم السنوي · 68 %',
  },
  {
    id: 'outfit-manrope',
    latinPair: 'Outfit · Manrope',
    arabicPair: 'Alexandria · Cairo',
    latinDisplay: "'Outfit Variable', 'Outfit', 'Plus Jakarta Sans Variable', system-ui, sans-serif",
    latinBody: "'Manrope Variable', 'Manrope', 'Inter Variable', system-ui, sans-serif",
    arabicDisplay: "'Alexandria Variable', 'Alexandria', 'Cairo Variable', system-ui, sans-serif",
    arabicBody: "'Cairo Variable', 'Cairo', 'IBM Plex Sans Arabic', system-ui, sans-serif",
    mono: "'JetBrains Mono Variable', 'JetBrains Mono', ui-monospace, monospace",
    sampleFr: 'Contrôle continu n° 2 · Corrigé',
    sampleAr: 'الفرض المحروس 2 · التصحيح',
  },
  {
    id: 'editorial-serif',
    latinPair: 'Source Serif 4 · Source Sans 3',
    arabicPair: 'Cairo · IBM Plex Arabic',
    latinDisplay: "'Source Serif 4 Variable', 'Source Serif 4', Georgia, serif",
    latinBody: "'Source Sans 3 Variable', 'Source Sans 3', 'Inter Variable', system-ui, sans-serif",
    arabicDisplay: "'Cairo Variable', 'Cairo', 'Alexandria Variable', system-ui, sans-serif",
    arabicBody: "'IBM Plex Sans Arabic', 'Source Sans 3 Variable', system-ui, sans-serif",
    mono: "'JetBrains Mono Variable', 'JetBrains Mono', ui-monospace, monospace",
    sampleFr: 'Chapitre III · Géométrie plane',
    sampleAr: 'الفصل الثالث · الهندسة المستوية',
  },
  {
    id: 'geist-system',
    latinPair: 'Geist · Inter',
    arabicPair: 'Alexandria · Readex Pro',
    latinDisplay: "'Geist Variable', 'Geist', 'Inter Variable', system-ui, sans-serif",
    latinBody: "'Inter Variable', 'Inter', 'Geist Variable', system-ui, sans-serif",
    arabicDisplay: "'Alexandria Variable', 'Alexandria', 'Readex Pro Variable', system-ui, sans-serif",
    arabicBody: "'Readex Pro Variable', 'Readex Pro', 'IBM Plex Sans Arabic', system-ui, sans-serif",
    mono: "'JetBrains Mono Variable', 'JetBrains Mono', ui-monospace, monospace",
    sampleFr: 'Cahier synchronisé · Hors ligne',
    sampleAr: 'دفتر متزامن · دون اتصال',
  },
];

export const FONT_PRESETS: readonly FontPreset[] = FONT_PRESET_LIST.map(item => item.id);
export const DEFAULT_FONT_PRESET: FontPreset = 'inter-fira';

const PRESET_BY_ID: Readonly<Record<FontPreset, FontPresetMeta>> = Object.fromEntries(
  FONT_PRESET_LIST.map(item => [item.id, item])
) as Readonly<Record<FontPreset, FontPresetMeta>>;

export function normalizeFontPreset(value: unknown): FontPreset {
  if (typeof value === 'string' && value in PRESET_BY_ID) {
    return value as FontPreset;
  }
  return DEFAULT_FONT_PRESET;
}

export function getFontPresetMeta(preset: FontPreset | undefined): FontPresetMeta {
  return PRESET_BY_ID[normalizeFontPreset(preset)];
}
