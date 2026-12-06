const HANDLED_SESSIONS_PREFIX = 'cdt_handled_sessions_v1_';
const MAX_HANDLED_KEYS = 40;

export interface SessionClaim {
  scope: string;
  key: string;
  classIds: readonly string[];
}

export function sessionClaimedByClass(
  classId: string | undefined,
  session: SessionClaim,
): boolean {
  if (!classId || !session.key) return false;
  return session.classIds.includes(classId);
}

function readHandledKeys(scope: string): string[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(`${HANDLED_SESSIONS_PREFIX}${scope}`);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === 'string' && item.length > 0)
      : [];
  } catch {
    return [];
  }
}

export function isCurrentSessionHandled(scope: string, key: string): boolean {
  if (!scope || !key) return false;
  return readHandledKeys(scope).includes(key);
}

export function markCurrentSessionHandled(scope: string, key: string): void {
  if (!scope || !key || typeof localStorage === 'undefined') return;
  try {
    const existing = readHandledKeys(scope).filter(item => item !== key);
    const next = [...existing, key].slice(-MAX_HANDLED_KEYS);
    localStorage.setItem(`${HANDLED_SESSIONS_PREFIX}${scope}`, JSON.stringify(next));
  } catch {
    /* stockage indisponible : l'état reste en mémoire */
  }
}
