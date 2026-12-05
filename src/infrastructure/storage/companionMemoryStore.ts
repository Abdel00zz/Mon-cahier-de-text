import { parseMemory, pruneMemory, type CompanionMemory } from '../../domain/assistant/companionMemory';

const PREFIX = 'cdt_companion_memory_v1:';

/** Mémoire locale à l'appareil, par compte : aucun texte de cahier, seulement des clés et des dates. */
export function readCompanionMemory(owner: string | undefined, now: number): CompanionMemory {
  try {
    return pruneMemory(parseMemory(localStorage.getItem(PREFIX + (owner ?? 'local'))), now);
  } catch {
    return {};
  }
}

export function writeCompanionMemory(owner: string | undefined, memory: CompanionMemory): void {
  try {
    const key = PREFIX + (owner ?? 'local');
    if (Object.keys(memory).length === 0) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(memory));
  } catch { /* Stockage plein ou privé : le robot garde sa mémoire de session. */ }
}
