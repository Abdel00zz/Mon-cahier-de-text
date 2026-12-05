/**
 * Veille légère des autres appareils du compte : chaque écriture cloud change
 * la révision du compte. Au premier plan, l'application la relit (un seul
 * identifiant, aucune donnée) et ne lance un rapatriement complet que si elle
 * a changé ; au retour sur l'application, la vérification est immédiate.
 * Rien ne tourne en arrière-plan ni hors ligne (startForegroundPolling).
 */
import { apiFetch } from '@/platform/apiFetch';
import { startForegroundPolling } from '../../platform/mobileScheduling';

const REVISION_WATCH_INTERVAL_MS = 45_000;

/** Révision du cloud à laquelle cet appareil est à jour. */
let known: string | undefined;

/** Après un rapatriement : l'appareil est à jour à cette révision. */
export const noteAccountRevision = (revision: unknown): void => {
  if (typeof revision === 'string' && revision) known = revision;
};

/**
 * Après un envoi : la nouvelle révision n'est retenue que si l'envoi partait
 * de la révision connue. Sinon un autre appareil a écrit entre-temps et la
 * veille déclenchera le rapatriement.
 */
export const noteOwnWrite = (previous: unknown, next: unknown): void => {
  if (typeof previous === 'string' && previous === (known ?? '')) noteAccountRevision(next);
};

export const watchAccountRevision = (owner: string, onRemoteChange: () => void): (() => void) => {
  known = undefined;
  return startForegroundPolling(async () => {
    if (known === undefined) return; // le premier rapatriement fixe le point de comparaison
    const response = await apiFetch('/api/sync?scope=revision', { credentials: 'same-origin', headers: { 'X-Workspace-Owner': owner } });
    if (!response.ok) return false;
    const { revision } = await response.json() as { revision?: unknown };
    if (typeof revision === 'string' && revision && revision !== known) onRemoteChange();
  }, { interval: REVISION_WATCH_INTERVAL_MS });
};
