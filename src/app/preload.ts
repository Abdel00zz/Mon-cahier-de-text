import { SettingsPage } from './screens';

/** A failed speculative load must remain retryable and never reject an event handler. */
const preload = (load: () => Promise<unknown>) => {
  let pending: Promise<unknown> | null = null;
  return () => {
    if (typeof window === 'undefined') return null;
    pending ??= load().catch(() => { pending = null; });
    return pending;
  };
};

/** Page de paramètres et emploi du temps, dès que le doigt ou la souris s'en approche. */
export const preloadSettingsPage = preload(() => Promise.all([
  SettingsPage.preload(),
  import('@/features/settings/SettingsContent').then(module => module.preloadSettingsSection('emploi')),
]));
