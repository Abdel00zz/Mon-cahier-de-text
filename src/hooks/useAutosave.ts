import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { registerWorkspaceWriter } from '@/infrastructure/storage/accountWorkspace';
import { logger } from '@/lib/logger';

/** `idle` : rien à écrire. `error` : la saisie est toujours là, mais pas encore écrite. */
export type AutosaveStatus = 'idle' | 'pending' | 'saved' | 'error';

interface AutosaveOptions {
  delay: number;
  onStatus?: (status: AutosaveStatus) => void;
}

/**
 * Écriture continue d'une saisie. `write` renvoie `false` (ou lève) quand rien n'a
 * été écrit : la valeur reste alors en attente et le prochain `flush` réessaie.
 */
export function createAutosave<T>(write: (value: T) => boolean | void, { delay, onStatus }: AutosaveOptions) {
  let pending: { value: T } | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const flush = (): boolean => {
    clearTimeout(timer);
    if (!pending) return true;
    try {
      if (write(pending.value) === false) throw new Error('Saisie non enregistrée.');
    } catch (error) {
      logger.error('Autosave failed', error);
      onStatus?.('error');
      return false;
    }
    pending = null;
    onStatus?.('saved');
    return true;
  };
  return {
    /** Le dernier geste compte : une rafale de choix ne fait qu'une écriture. */
    schedule(value: T) {
      pending = { value };
      clearTimeout(timer);
      timer = setTimeout(flush, delay);
      onStatus?.('pending');
    },
    flush,
    /** Abandon volontaire d'une valeur qui n'a pas pu être écrite. */
    drop() { clearTimeout(timer); pending = null; onStatus?.('idle'); },
  };
}

/**
 * Appelle `flush` à chaque instant où la page peut disparaître : application en
 * arrière-plan, onglet fermé, changement de compte, puis au nettoyage.
 */
export function flushOnExit(flush: () => boolean): () => void {
  const unregister = registerWorkspaceWriter(flush);
  const onHidden = () => { if (document.visibilityState === 'hidden') flush(); };
  window.addEventListener('pagehide', flush);
  document.addEventListener('visibilitychange', onHidden);
  return () => {
    unregister();
    window.removeEventListener('pagehide', flush);
    document.removeEventListener('visibilitychange', onHidden);
    flush();
  };
}

export function useAutosave<T>(write: (value: T) => boolean | void, delay = 250) {
  const latest = useRef(write);
  latest.current = write;
  const [status, setStatus] = useState<AutosaveStatus>('idle');
  const autosave = useMemo(() => createAutosave<T>(value => latest.current(value), { delay, onStatus: setStatus }), [delay]);
  useEffect(() => flushOnExit(autosave.flush), [autosave]);
  const schedule = useCallback((value: T) => autosave.schedule(value), [autosave]);
  return { status, schedule, flush: autosave.flush, drop: autosave.drop };
}
