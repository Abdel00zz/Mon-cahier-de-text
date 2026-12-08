export interface InboxLongPollOptions<T extends { signature?: string }> {
    wait: number;
    isActive: () => boolean;
    load: (params: { wait: number; since: string }) => Promise<T>;
    onPage: (page: T) => void;
}

/**
 * Loops long-poll requests while the tab is visible and online, with exponential backoff on failures.
 */
export async function runInboxLongPoll<T extends { signature?: string }>(
    options: InboxLongPollOptions<T>,
): Promise<void> {
    let since = '';
    let backoffMs = 2_000;

    while (options.isActive()) {
        try {
            const page = await options.load({ wait: options.wait, since });
            if (!options.isActive()) return;
            if (typeof page.signature === 'string') {
                since = page.signature;
            }
            options.onPage(page);
            backoffMs = 2_000;
            // Small pause between cycles to avoid tight loops when mock API returns immediately
            await new Promise(resolve => setTimeout(resolve, 4_000));
        } catch (error) {
            if (!options.isActive()) return;
            if (error instanceof DOMException && error.name === 'AbortError') return;
            await new Promise(resolve => setTimeout(resolve, backoffMs));
            backoffMs = Math.min(30_000, backoffMs * 2);
        }
    }
}
