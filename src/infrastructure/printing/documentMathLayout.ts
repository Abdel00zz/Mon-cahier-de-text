/**
 * Ajuste la taille des formules mathématiques trop larges pour tenir dans la
 * largeur imprimable (A5 / A4) sans débordement ni troncature.
 */
export function fitDocumentMath(root: HTMLElement | null | undefined): void {
  if (!root || typeof window === 'undefined') return;
  const availableWidth = root.clientWidth;
  if (availableWidth <= 0) return;

  const blocks = root.querySelectorAll<HTMLElement>('.katex-display, .katex');
  for (const block of blocks) {
    block.style.removeProperty('font-size');
    block.style.removeProperty('transform');
    block.style.removeProperty('transform-origin');

    const container = block.closest<HTMLElement>('.devoir-document, .print-col-content, .doc-line') ?? root;
    const maxWidth = container.clientWidth > 0 ? container.clientWidth : availableWidth;
    const width = block.scrollWidth;
    if (width > maxWidth + 1 && maxWidth > 0) {
      const ratio = Math.max(0.68, Math.min(1, (maxWidth - 2) / width));
      block.style.fontSize = `${(ratio * 100).toFixed(1)}%`;
    }
  }
}
