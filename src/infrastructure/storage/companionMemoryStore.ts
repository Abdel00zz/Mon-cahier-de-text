import { parseMemory, pruneMemory, type CompanionMemory } from '../../domain/assistant/companionMemory';

const storageKey = (owner: string | undefined) => `cdt_companion_memory_v1_${owner ?? 'local'}`;

export function readCompanionMemory(owner: string | undefined, now = Date.now()): CompanionMemory {
  if (typeof localStorage === 'undefined') return {};
  try {
    const raw = localStorage.getItem(storageKey(owner));
    return pruneMemory(parseMemory(raw), now);
  } catch {
    return {};
  }
}

export function writeCompanionMemory(owner: string | undefined, memory: CompanionMemory, now = Date.now()): void {
  if (typeof localStorage === 'undefined') return;
  try {
    const pruned = pruneMemory(memory, now);
    localStorage.setItem(storageKey(owner), JSON.stringify(pruned));
  } catch {
    // ignore storage quota errors for companion memory
  }
}
