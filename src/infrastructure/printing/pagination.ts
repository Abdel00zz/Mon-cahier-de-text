const A4_PAGE_PX_FALLBACK = 1040;

function estimatePageHeightPx(): number {
  if (typeof document === 'undefined' || !document.body) return A4_PAGE_PX_FALLBACK;
  const probe = document.createElement('div');
  probe.style.cssText = 'position:absolute;visibility:hidden;pointer-events:none;height:275mm;width:1px;';
  document.body.appendChild(probe);
  const height = probe.getBoundingClientRect().height;
  probe.remove();
  return height > 0 ? height : A4_PAGE_PX_FALLBACK;
}

/**
 * Ajuste légèrement `--print-fill` pour éviter qu'une poignée de lignes ne
 * déborde seule sur une nouvelle feuille A4.
 */
export function balancePrintLayout(root: HTMLElement): void {
  if (!root || !root.isConnected) return;
  root.style.setProperty('--print-fill', '1');

  const pageHeight = estimatePageHeightPx();
  const totalHeight = root.scrollHeight;
  if (totalHeight <= 0 || pageHeight <= 0) return;

  const pagesFloat = totalHeight / pageHeight;
  const pages = Math.max(1, Math.ceil(pagesFloat));
  const remainder = pagesFloat - Math.floor(pagesFloat);

  let fill = 1;
  let mode = 'natural';

  if (pages > 1 && remainder > 0 && remainder < 0.14) {
    fill = Math.max(0.92, 1 - remainder * 0.45);
    mode = 'compact';
  }

  root.style.setProperty('--print-fill', fill.toFixed(3));
  root.dataset.printFillMode = mode;
  root.dataset.printFillFactor = fill.toFixed(3);
  root.dataset.printPages = String(Math.max(1, Math.ceil((root.scrollHeight || totalHeight) / pageHeight)));
}

export function clearPrintBalance(root: HTMLElement): void {
  if (!root) return;
  root.style.removeProperty('--print-fill');
  delete root.dataset.printFillMode;
  delete root.dataset.printFillFactor;
  delete root.dataset.printPages;
}
