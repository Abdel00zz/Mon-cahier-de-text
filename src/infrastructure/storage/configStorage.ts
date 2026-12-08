import type { AppConfig } from '../../types';

const CONFIG_STORAGE_KEY = 'appConfig_v1';

export function readCachedConfig(storage?: Storage): AppConfig {
  const target = storage ?? (typeof localStorage !== 'undefined' ? localStorage : undefined);
  const fallback: AppConfig = {
    establishmentName: '',
    defaultTeacherName: '',
    applicationLocale: 'ar',
    theme: 'light',
    palette: 'ardoise',
    schedules: [],
    timetable: [],
    absences: [],
  };
  if (!target) return fallback;
  try {
    const raw = target.getItem(CONFIG_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return fallback;
    return { ...fallback, ...(parsed as AppConfig) };
  } catch {
    return fallback;
  }
}
