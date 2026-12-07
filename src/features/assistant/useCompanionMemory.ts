import { useCallback, useEffect, useMemo, useState } from 'react';
import { completeMessage, postponeMessage, postponedKeys, recordMessageView, type CompanionMemory } from '@/domain/assistant/companionMemory';
import { readCompanionMemory, writeCompanionMemory } from '@/infrastructure/storage/companionMemoryStore';

/** Reports et vues du compagnon, persistés par compte pour ne pas répéter le même message à chaque visite. */
export function useCompanionMemory(owner: string | undefined, today: string) {
  const [state, setState] = useState<{ owner: string | undefined; memory: CompanionMemory }>(() => ({ owner, memory: readCompanionMemory(owner, Date.now()) }));
  const memory = state.owner === owner ? state.memory : readCompanionMemory(owner, Date.now());
  useEffect(() => {
    if (state.owner !== owner) setState({ owner, memory: readCompanionMemory(owner, Date.now()) });
  }, [owner, state.owner]);

  const update = useCallback((change: (current: CompanionMemory) => CompanionMemory) => {
    setState(current => {
      const base = current.owner === owner ? current.memory : readCompanionMemory(owner, Date.now());
      const next = change(base);
      if (next === base) return current.owner === owner ? current : { owner, memory: base };
      writeCompanionMemory(owner, next);
      return { owner, memory: next };
    });
  }, [owner]);

  const postpone = useCallback((key: string) => update(current => postponeMessage(current, key, Date.now())), [update]);
  const view = useCallback((key: string) => update(current => recordMessageView(current, key, today, Date.now())), [update, today]);
  const complete = useCallback((key: string) => update(current => completeMessage(current, key, Date.now())), [update]);
  const reset = useCallback(() => update(() => ({})), [update]);
  // Recalculé à chaque changement de jour : un report échu ramène son message.
  const postponed = useMemo(() => postponedKeys(memory, Date.now()), [memory, today]);
  const seenToday = useCallback((key: string) => memory[key]?.lastDay === today, [memory, today]);
  return { postponed, postpone, complete, view, reset, seenToday };
}
