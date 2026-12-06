import type { AppConfig } from '@/types';

const CONFIG_STORAGE_KEY = 'appConfig_v1';

export function readCachedConfig(storage: Storage = localStorage): Partial<AppConfig> {
  if (typeof storage === 'undefined') return {};
  try {
    const raw = storage.getItem(CONFIG_STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Partial<AppConfig>)
      : {};
  } catch {
    return {};
  }
}
