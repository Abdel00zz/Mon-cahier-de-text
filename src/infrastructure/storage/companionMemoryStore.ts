import { parseMemory, pruneMemory, type CompanionMemory } from '@/domain/assistant/companionMemory';

const MEMORY_KEY_PREFIX = 'cdt_companion_memory_v1_';

function storageKey(owner: string | undefined): string {
  return `${MEMORY_KEY_PREFIX}${owner ?? 'local'}`;
}

export function readCompanionMemory(owner: string | undefined, now: number): CompanionMemory {
  if (typeof localStorage === 'undefined') return {};
  try {
    const raw = localStorage.getItem(storageKey(owner));
    return pruneMemory(parseMemory(raw), now);
  } catch {
    return {};
  }
}

export function writeCompanionMemory(owner: string | undefined, memory: CompanionMemory): void {
  if (typeof localStorage === 'undefined') return;
  try {
    const pruned = pruneMemory(memory, Date.now());
    if (Object.keys(pruned).length === 0) {
      localStorage.removeItem(storageKey(owner));
    } else {
      localStorage.setItem(storageKey(owner), JSON.stringify(pruned));
    }
  } catch {
    /* stockage indisponible */
  }
}
