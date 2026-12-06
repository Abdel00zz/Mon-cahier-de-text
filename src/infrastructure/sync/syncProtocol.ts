/**
 * Constantes partagées du protocole de synchronisation client ↔ API.
 * Module pur (Node ESM + navigateur) : aucune dépendance DOM ou React.
 */

export const SYNC_ENCODING = 'gzip-base64';

/** Plafond de décompression côté serveur (3 Mio). */
export const MAX_SYNC_EXPANDED_BYTES = 3 * 1024 * 1024;

/** Budget maximal d'un lot de cahiers poussé en une requête (~700 Ko). */
export const PUSH_BATCH_BUDGET_BYTES = 700 * 1024;
