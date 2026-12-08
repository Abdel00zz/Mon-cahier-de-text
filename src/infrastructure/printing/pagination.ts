/**
 * Measures the rendered print surface and sets vertical balance hints for A4 pagination.
 */
const A4_CONTENT_HEIGHT_PX = 1040;

export function balancePrintLayout(root: HTMLElement): void {
    try {
        const height = root.scrollHeight;
        if (!height || !Number.isFinite(height)) return;
        const pages = Math.max(1, Math.ceil(height / A4_CONTENT_HEIGHT_PX));
        root.dataset.printPages = String(pages);
        root.dataset.printFillMode = 'auto';
        root.dataset.printFillFactor = '1';
        root.style.setProperty('--print-fill', '1');
    } catch {
        // Non-critical layout hint
    }
}

export function clearPrintBalance(root: HTMLElement): void {
    try {
        root.style.removeProperty('--print-fill');
        delete root.dataset.printFillMode;
        delete root.dataset.printFillFactor;
        delete root.dataset.printPages;
    } catch {
        // Ignore cleanup errors
    }
}
