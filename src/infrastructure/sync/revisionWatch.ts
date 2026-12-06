import { isForegroundOnline } from '../device/mobileScheduling';
import { requestSyncJson } from './syncTransport';

const REVISION_POLL_INTERVAL_MS = 45_000;
const CHANNEL_NAME = 'cdt_account_revision_v1';

let latestKnownRevision: string | undefined;
const ownWriteRevisions = new Set<string>();

export function noteAccountRevision(revision?: string): void {
  if (typeof revision === 'string' && revision) {
    latestKnownRevision = revision;
  }
}

export function noteOwnWrite(previousRevision?: string, nextRevision?: string): void {
  if (typeof previousRevision === 'string' && previousRevision) {
    ownWriteRevisions.add(previousRevision);
  }
  if (typeof nextRevision === 'string' && nextRevision) {
    ownWriteRevisions.add(nextRevision);
    latestKnownRevision = nextRevision;
    if (ownWriteRevisions.size > 40) {
      const first = ownWriteRevisions.values().next().value;
      if (first) ownWriteRevisions.delete(first);
    }
  }
}

export function watchAccountRevision(owner: string, onRemoteChange: () => void): () => void {
  if (typeof window === 'undefined' || !owner) return () => {};

  let disposed = false;
  let checking = false;

  const checkRevision = async () => {
    if (disposed || checking || !isForegroundOnline()) return;
    checking = true;
    try {
      const data = await requestSyncJson<{ revision?: string }>(
        '/api/sync?scope=revision',
        { credentials: 'same-origin', headers: { 'X-Workspace-Owner': owner } },
        10_000,
      );
      if (disposed || !data.revision) return;
      if (ownWriteRevisions.has(data.revision)) {
        latestKnownRevision = data.revision;
        return;
      }
      if (latestKnownRevision && data.revision !== latestKnownRevision) {
        latestKnownRevision = data.revision;
        onRemoteChange();
      } else {
        latestKnownRevision = data.revision;
      }
    } catch {
      /* ignore transient revision polling errors */
    } finally {
      checking = false;
    }
  };

  let channel: BroadcastChannel | null = null;
  if (typeof BroadcastChannel !== 'undefined') {
    try {
      channel = new BroadcastChannel(CHANNEL_NAME);
      channel.onmessage = event => {
        const msg = event.data as { owner?: string; revision?: string } | undefined;
        if (disposed || msg?.owner !== owner) return;
        if (msg.revision && ownWriteRevisions.has(msg.revision)) return;
        onRemoteChange();
      };
    } catch {
      channel = null;
    }
  }

  const timer = window.setInterval(() => {
    void checkRevision();
  }, REVISION_POLL_INTERVAL_MS);

  const onFocus = () => {
    void checkRevision();
  };
  window.addEventListener('focus', onFocus);

  return () => {
    disposed = true;
    window.clearInterval(timer);
    window.removeEventListener('focus', onFocus);
    try {
      channel?.close();
    } catch {
      /* ignore */
    }
  };
}
