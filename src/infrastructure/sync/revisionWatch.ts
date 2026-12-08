/**
 * Tracks cloud account revisions across tabs using BroadcastChannel / storage events
 * so writes from another tab trigger an immediate pull without waiting for the polling cadence.
 */
let lastKnownRevision: string | null = null;
const ownRevisions = new Set<string>();

export function noteAccountRevision(revision?: string): void {
    if (typeof revision === 'string' && revision) {
        lastKnownRevision = revision;
    }
}

export function noteOwnWrite(previousRevision?: string, revision?: string): void {
    if (typeof previousRevision === 'string' && previousRevision) {
        ownRevisions.add(previousRevision);
    }
    if (typeof revision === 'string' && revision) {
        ownRevisions.add(revision);
        lastKnownRevision = revision;
        if (typeof BroadcastChannel !== 'undefined') {
            try {
                const channel = new BroadcastChannel('cdt_account_revision_v1');
                channel.postMessage({ revision });
                channel.close();
            } catch {
                // Ignore unsupported BroadcastChannel
            }
        }
    }
}

export function watchAccountRevision(
    _owner: string,
    onRemoteChange: () => void,
): () => void {
    if (typeof BroadcastChannel === 'undefined') {
        return () => {};
    }
    let channel: BroadcastChannel | null = null;
    try {
        channel = new BroadcastChannel('cdt_account_revision_v1');
        channel.onmessage = (event: MessageEvent<{ revision?: string }>) => {
            const revision = event.data?.revision;
            if (!revision || revision === lastKnownRevision || ownRevisions.has(revision)) return;
            lastKnownRevision = revision;
            onRemoteChange();
        };
    } catch {
        return () => {};
    }
    return () => {
        try {
            channel?.close();
        } catch {
            // Ignore close errors
        }
    };
}
