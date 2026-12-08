export type PrintOutcome = 'completed' | 'printed' | 'confirmation-required' | 'cancelled' | 'failed';

/**
 * Waits for webfonts and images inside the print root to finish loading before printing.
 */
export async function preparePrintContent(root: HTMLElement): Promise<void> {
    if (typeof document !== 'undefined' && document.fonts?.ready) {
        try {
            await Promise.race([
                document.fonts.ready,
                new Promise(resolve => setTimeout(resolve, 2000)),
            ]);
        } catch {
            // Proceed even if font readiness fails
        }
    }

    const images = Array.from(root.querySelectorAll('img'));
    await Promise.all(
        images.map(async img => {
            if (img.complete) return;
            await new Promise<void>(resolve => {
                const done = () => resolve();
                img.addEventListener('load', done, { once: true });
                img.addEventListener('error', done, { once: true });
                setTimeout(done, 2000);
            });
        }),
    );

    await new Promise<void>(resolve => {
        if (typeof requestAnimationFrame === 'function') {
            requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
        } else {
            resolve();
        }
    });
}

/**
 * Invokes browser native print and returns confirmation-required so the teacher
 * can confirm whether the pages were actually printed.
 */
export async function printDocument(): Promise<PrintOutcome> {
    if (typeof window === 'undefined' || typeof window.print !== 'function') {
        return 'failed';
    }
    try {
        window.print();
        return 'confirmation-required';
    } catch {
        return 'failed';
    }
}
