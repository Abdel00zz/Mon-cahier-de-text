import type { AppLocale } from '../types';
import { shareInvitation } from '../constants/share';

export type ShareOutcome = 'shared' | 'cancelled' | 'fallback';

interface ShareEnvironment {
  share?: (data: ShareData) => Promise<void>;
  open: (url: string) => void;
  origin: string;
}

const browserEnvironment = (): ShareEnvironment => ({
  share: typeof navigator !== 'undefined' && typeof navigator.share === 'function' ? data => navigator.share(data) : undefined,
  open: url => { window.open(url, '_blank', 'noopener,noreferrer'); },
  origin: window.location.origin,
});

/**
 * Recommander l'app : la feuille de partage du téléphone si elle existe,
 * sinon WhatsApp sans destinataire (l'enseignant choisit son collègue).
 * Rien n'est envoyé au serveur ; annuler n'est pas une erreur.
 */
export async function shareApp(locale: AppLocale, environment: ShareEnvironment = browserEnvironment()): Promise<ShareOutcome> {
  const invitation = shareInvitation(locale, environment.origin);
  if (environment.share) {
    try {
      await environment.share(invitation);
      return 'shared';
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return 'cancelled';
      // Partage refusé par le navigateur : on bascule sur le lien.
    }
  }
  environment.open(`https://wa.me/?text=${encodeURIComponent(`${invitation.text} ${invitation.url}`)}`);
  return 'fallback';
}
