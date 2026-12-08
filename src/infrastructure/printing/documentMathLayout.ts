/**
 * Scales overly wide KaTeX display formulas down to fit within the printable sheet width.
 */
export function fitDocumentMath(root: HTMLElement): void {
    try {
        const maxWidth = root.clientWidth;
        if (!maxWidth) return;
        const blocks = root.querySelectorAll<HTMLElement>('.katex-display');
        for (const block of Array.from(blocks)) {
            const inner = block.querySelector<HTMLElement>('.katex');
            if (!inner) continue;
            inner.style.transform = '';
            inner.style.transformOrigin = '';
            const width = inner.scrollWidth;
            if (width > maxWidth - 8) {
                const scale = Math.max(0.65, (maxWidth - 8) / width);
                inner.style.transform = `scale(${scale.toFixed(3)})`;
                inner.style.transformOrigin = root.dir === 'rtl' ? 'right center' : 'left center';
            }
        }
    } catch {
        // Non-critical visual scaling
    }
}
