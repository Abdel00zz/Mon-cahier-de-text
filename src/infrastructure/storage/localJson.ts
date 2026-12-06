export class LocalSyncDataError extends Error {
  readonly key: string;
  constructor(key: string, message = `Données locales illisibles (${key}).`) {
    super(message);
    this.name = 'LocalSyncDataError';
    this.key = key;
  }
}

export function parseLocalJson<T>(raw: string | null, key: string, fallback: T): T {
  if (raw === null) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    throw new LocalSyncDataError(key);
  }
}
