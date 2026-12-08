const A4_PAGE_HEIGHT_PX = 1040;

/**
 * Computes the virtual starting page number of a partial print selection
 * by measuring the full off-screen `.print-document.print-measure` surface.
 */
export async function resolveVirtualPageStart(
    datesToRecord: readonly string[],
    prepare: (root: HTMLElement) => Promise<void>,
): Promise<number> {
    if (typeof document === 'undefined' || datesToRecord.length === 0) return 1;
    const measureRoot = document.querySelector<HTMLElement>('.print-document.print-measure');
    if (!measureRoot) return 1;

    try {
        await prepare(measureRoot);
        const firstDate = datesToRecord[0];
        const rows = Array.from(measureRoot.querySelectorAll<HTMLElement>('tr[data-print-dates]'));
        const rootTop = measureRoot.getBoundingClientRect().top;
        for (const row of rows) {
            const dates = (row.dataset.printDates ?? '').split(',').filter(Boolean);
            if (dates.includes(firstDate)) {
                const offset = Math.max(0, row.getBoundingClientRect().top - rootTop);
                return Math.max(1, Math.floor(offset / A4_PAGE_HEIGHT_PX) + 1);
            }
        }
    } catch {
        // Fall back to page 1
    }
    return 1;
}
