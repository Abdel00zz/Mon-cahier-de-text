const QUARANTINE_PREFIX = 'cdt_quarantine_v1_';

export function isQuotaError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const err = error as { name?: unknown; code?: unknown };
  return (
    err.name === 'QuotaExceededError' ||
    err.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
    err.code === 22 ||
    err.code === 1014
  );
}

export function writeDurably(key: string, value: string, storage: Storage = localStorage): void {
  storage.setItem(key, value);
}

export function removeQuarantine(classId: string, storage: Storage = localStorage): void {
  try {
    storage.removeItem(`${QUARANTINE_PREFIX}${classId}`);
  } catch {
    /* stockage indisponible */
  }
}

export async function requestPersistentStorage(): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.storage?.persist) return false;
  try {
    const already = await navigator.storage.persisted?.();
    if (already) return true;
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}
