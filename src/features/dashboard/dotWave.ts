/**
 * Vague de points du tableau de bord : calcul pur, sans écran.
 * Une crête large et douce traverse la page en diagonale ; une seconde, plus
 * faible et d'un autre rythme, évite que le mouvement se répète à l'œil.
 */
export interface FieldSize { width: number; height: number; rtl?: boolean }
interface Crest { x: number; y: number; length: number; seconds: number; bend: number; weight: number }

/* `x`, `y` : direction. `length` : écart entre deux crêtes, en part du trajet, donc
   toujours plus d'un écran : une seule crête visible à la fois. */
const CRESTS: readonly Crest[] = [
  { x: .8, y: .6, length: 1.25, seconds: 20, bend: .05, weight: 1 },
  { x: -.34, y: .94, length: 1.45, seconds: 31, bend: .07, weight: .38 },
];
const TURN = Math.PI * 2;

/** Une bosse unique par tour, à bords très doux (0 → 1 → 0). */
const swell = (turns: number) => ((1 + Math.cos(turns * TURN)) / 2) ** 6;

/** Intensité d'un point, de 0 (repos) à 1 (crête), à l'instant donné en secondes. */
export function dotWave(x: number, y: number, seconds: number, { width, height, rtl }: FieldSize): number {
  const across = rtl ? width - x : x;
  let rest = 1;
  for (const crest of CRESTS) {
    const span = Math.abs(crest.x) * width + crest.y * height || 1;
    const along = (across * crest.x + y * crest.y) / span;
    const side = (y * crest.x - across * crest.y) / span;
    const turns = (along + crest.bend * Math.sin(side * TURN)) / crest.length - seconds / crest.seconds;
    rest *= 1 - crest.weight * swell(turns);
  }
  return 1 - rest;
}

const fade = (value: number, from: number, to: number) => {
  const part = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return part * part * (3 - 2 * part);
};

/** Présence d'un point, de 0 à 1 : plus pâle sous l'en-tête, il s'efface vers les bords. */
export const dotPresence = (x: number, y: number, { width, height }: FieldSize): number =>
  (.5 + .5 * fade(y, 60, 240)) * fade(Math.min(x, width - x), -12, 44) * fade(height - y, -12, 60);
