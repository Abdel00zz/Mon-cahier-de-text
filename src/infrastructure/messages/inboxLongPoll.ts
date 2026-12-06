import { delay } from 'es-toolkit';
import { retryDelayMs } from '../sync/syncTransport';

export interface InboxLongPollOptions<T extends { signature?: string }> {
  wait: number;
  isActive: () => boolean;
  load: (params: { wait: number; since: string }) => Promise<T>;
  onPage: (page: T) => void;
}

/**
 * Maintient une boucle de long-polling pour la boîte de réception tant que
 * l'onglet est actif, en ligne et au premier plan.
 */
export async function runInboxLongPoll<T extends { signature?: string }>({
  wait,
  isActive,
  load,
  onPage,
}: InboxLongPollOptions<T>): Promise<void> {
  let since = '';
  let attempt = 0;

  while (isActive()) {
    try {
      const page = await load({ wait, since });
      if (!isActive()) return;
      attempt = 0;
      if (typeof page.signature === 'string') {
        since = page.signature;
      }
      onPage(page);
      await delay(250);
    } catch (error) {
      if (!isActive()) return;
      if (error instanceof DOMException && error.name === 'AbortError') return;
      await delay(Math.max(1_500, retryDelayMs(attempt++)));
    }
  }
}
