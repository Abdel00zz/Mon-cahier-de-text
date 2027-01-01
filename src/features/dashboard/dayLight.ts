export type DayLight = 'matin' | 'journee' | 'soir';

/** Lumière du fond selon l'heure de l'appareil : elle change au fil de la journée, jamais sous les yeux. */
export const dayLight = (hour: number): DayLight => (hour >= 5 && hour < 11 ? 'matin' : hour >= 11 && hour < 17 ? 'journee' : 'soir');
