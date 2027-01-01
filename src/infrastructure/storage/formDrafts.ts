import { fingerprintNode } from '@/domain/intelligence/fingerprint';
import { logger } from '@/lib/logger';
import { writeDurably } from './safeStorage';

/**
 * Brouillon de secours : copie, sur cet appareil seulement, d'une saisie qui n'est pas encore
 * enregistrée. Il ne sert qu'après une coupure (page rechargée, onglet fermé, batterie vide).
 * Le préfixe figure dans `accountWorkspace` : un brouillon ne passe jamais d'un compte à l'autre.
 */
export const FORM_DRAFT_PREFIX = 'formDraft_v1_';
export const FORM_DRAFT_MAX_AGE_MS = 14 * 86_400_000;

type DraftStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>;
interface StoredDraft<T> { savedAt: number; value: T }

/**
 * `base` est la version enregistrée au moment de l'ouverture : si la ligne a changé entre-temps,
 * la clé change aussi et un vieux brouillon ne recouvre jamais un texte plus récent.
 */
export const formDraftKey = (kind: 'content' | 'session' | 'document' | 'message' | 'absence', place: string, base?: object): string =>
  `${FORM_DRAFT_PREFIX}${kind}:${place}${base ? `:${fingerprintNode(base)}` : ''}`;

const parse = <T>(raw: string | null, now: number): StoredDraft<T> | null => {
  try {
    const draft = JSON.parse(raw ?? 'null') as StoredDraft<T> | null;
    return draft && Number.isFinite(draft.savedAt) && now - draft.savedAt < FORM_DRAFT_MAX_AGE_MS && draft.value !== undefined ? draft : null;
  } catch { return null; }
};

export const readFormDraft = <T>(key: string, storage: DraftStorage = localStorage, now = Date.now()): T | null =>
  parse<T>(storage.getItem(key), now)?.value ?? null;

/** Un filet, pas un enregistrement : son échec est noté et ne bloque jamais la saisie. */
export function writeFormDraft(key: string, value: unknown, storage: DraftStorage = localStorage, now = Date.now()): void {
  try { writeDurably(key, JSON.stringify({ savedAt: now, value }), storage); }
  catch (error) { logger.warn('Form draft not stored', error); }
}

export const removeFormDraft = (key: string, storage: DraftStorage = localStorage): void => { storage.removeItem(key); };

/** Retire les brouillons expirés ou illisibles. */
export function pruneFormDrafts(storage: DraftStorage = localStorage, now = Date.now()): void {
  const keys = Array.from({ length: storage.length }, (_, index) => storage.key(index));
  for (const key of keys) {
    if (key?.startsWith(FORM_DRAFT_PREFIX) && !parse(storage.getItem(key), now)) storage.removeItem(key);
  }
}
