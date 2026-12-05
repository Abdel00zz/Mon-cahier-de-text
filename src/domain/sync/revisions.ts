/**
 * Révisions du cloud : chaque cahier et les réglages portent un compteur
 * incrémenté à chaque écriture acceptée. Un appareil annonce la révision sur
 * laquelle il a travaillé ; l'écriture n'est acceptée que si personne n'a écrit
 * entre-temps (comparer-puis-écrire, contrôle de concurrence optimiste).
 * Sinon l'appareil fusionne d'abord la version du cloud avec la sienne, puis
 * renvoie le résultat : aucune modification n'est écrasée sans être vue.
 */

/** Révision stockée (0 pour une donnée écrite avant l'introduction des révisions). */
export const revisionOf = (value: unknown): number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : 0;

/** Révision de départ annoncée par un appareil ; absente chez les anciennes versions de l'application. */
export const baseRevisionOf = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : undefined;

/**
 * Une écriture fondée sur la révision courante est acceptée ; fondée sur une
 * révision dépassée, elle est refusée. Un client sans révision garde la règle
 * historique (horodatage le plus récent).
 */
export const acceptsWrite = (baseRev: number | undefined, currentRev: number, legacyAccepts: () => boolean): boolean =>
  baseRev === undefined ? legacyAccepts() : baseRev === currentRev;
