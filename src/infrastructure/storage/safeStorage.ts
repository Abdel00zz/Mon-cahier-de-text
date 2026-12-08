export class LocalQuotaError extends Error {
  constructor(message = 'Local storage quota exceeded') {
    super(message);
    this.name = 'LocalQuotaError';
  }
}

export function isQuotaError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  if (error instanceof LocalQuotaError) return true;
  const domErr = error as { name?: string; code?: number };
  return (
    domErr.name === 'QuotaExceededError' ||
    domErr.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
    domErr.code === 22 ||
    domErr.code === 1014
  );
}

export function readStorageItem(key: string, storage?: Storage): string | null {
  const target = storage ?? (typeof localStorage !== 'undefined' ? localStorage : undefined);
  if (!target) return null;
  try {
    return target.getItem(key);
  } catch {
    return null;
  }
}

export function writeStorageItem(key: string, value: string, storage?: Storage): boolean {
  const target = storage ?? (typeof localStorage !== 'undefined' ? localStorage : undefined);
  if (!target) return false;
  try {
    target.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

export function removeStorageItem(key: string, storage?: Storage): void {
  const target = storage ?? (typeof localStorage !== 'undefined' ? localStorage : undefined);
  if (!target) return;
  try {
    target.removeItem(key);
  } catch {
    // ignore storage unavailability
  }
}

export function writeDurably(key: string, value: string, storage?: Storage): void {
  const target = storage ?? (typeof localStorage !== 'undefined' ? localStorage : undefined);
  if (!target) return;
  try {
    target.setItem(key, value);
  } catch (error) {
    if (isQuotaError(error)) {
      throw new LocalQuotaError();
    }
    throw error;
  }
}

export function removeQuarantine(classId: string): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.removeItem(`quarantine_v1_${classId}`);
  } catch {
    // ignore storage unavailability
  }
}

export async function requestPersistentStorage(): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.storage?.persist) return false;
  try {
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}
