import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { captureWorkspaceLease } from '@/infrastructure/storage/accountWorkspace';
import { pruneFormDrafts, readFormDraft, removeFormDraft, writeFormDraft } from '@/infrastructure/storage/formDrafts';
import { createAutosave, flushOnExit } from './useAutosave';

/**
 * Copie de secours d'un formulaire pendant la frappe. La fenêtre appelle `take` une fois, en
 * s'initialisant ; ensuite tout est automatique : une fermeture normale (enregistrée ou
 * abandonnée) efface le brouillon, une coupure le laisse en place pour la prochaine ouverture.
 */
export function useFormDraft<T>({ open, dirty, value }: { open: boolean; dirty: boolean; value: T }) {
  /** Clé fixée à l'ouverture : la ligne peut changer de place pendant la saisie. */
  const active = useRef<string | null>(null);
  const [resumed, setResumed] = useState(false);
  const [sameWorkspace] = useState(() => captureWorkspaceLease());
  const autosave = useMemo(() => createAutosave<T>(next => {
    if (active.current && sameWorkspace()) writeFormDraft(active.current, next);
  }, { delay: 400 }), [sameWorkspace]);

  const take = useCallback((key: string): T | null => {
    autosave.drop();
    active.current = key;
    let saved: T | null = null;
    try { pruneFormDrafts(); saved = readFormDraft<T>(key); } catch { /* Stockage indisponible : la saisie reste possible. */ }
    setResumed(saved !== null);
    return saved;
  }, [autosave]);
  const forget = useCallback(() => {
    autosave.drop();
    if (active.current) removeFormDraft(active.current);
    setResumed(false);
  }, [autosave]);
  /** Fenêtre démontée en même temps qu'elle se ferme : à appeler avant `onClose`. */
  const finish = useCallback(() => { forget(); active.current = null; }, [forget]);

  useEffect(() => flushOnExit(autosave.flush), [autosave]);
  const wasDirty = useRef(false);
  useEffect(() => {
    if (open && dirty) autosave.schedule(value);
    // Tout effacé ou remis comme avant, ou fenêtre fermée normalement : plus rien à secourir.
    else if (wasDirty.current) forget();
    wasDirty.current = open && dirty;
  }, [autosave, forget, open, dirty, value]);

  return { take, finish, resumed: resumed && dirty };
}
