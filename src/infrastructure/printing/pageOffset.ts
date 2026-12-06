const A4_PRINTABLE_HEIGHT_MM = 275; // 297mm - (10mm top + 12mm bottom)

function measureMmInPx(mm: number): number {
  if (typeof document === 'undefined' || !document.body) return (mm * 96) / 25.4;
  const probe = document.createElement('div');
  probe.style.cssText = `position:absolute;visibility:hidden;pointer-events:none;height:${mm}mm;width:1px;`;
  document.body.appendChild(probe);
  const px = probe.getBoundingClientRect().height;
  probe.remove();
  return px > 0 ? px : (mm * 96) / 25.4;
}

/**
 * Calcule le numéro de la première page d'un tirage partiel à partir de la
 * composition virtuelle du cahier complet (`.print-document.print-measure`).
 */
export async function resolveVirtualPageStart(
  datesToPrint: readonly string[],
  preparePrintContent: (root: HTMLElement) => Promise<void>,
): Promise<number> {
  if (typeof document === 'undefined' || datesToPrint.length === 0) return 1;
  const measureRoot = document.querySelector<HTMLElement>('.print-document.print-measure');
  if (!measureRoot) return 1;

  await preparePrintContent(measureRoot);

  const wanted = new Set(datesToPrint);
  const rows = Array.from(measureRoot.querySelectorAll<HTMLElement>('[data-print-dates]'));
  const targetRow = rows.find(row => {
    const raw = row.dataset.printDates ?? '';
    return raw.split(',').some(date => wanted.has(date.trim()));
  });
  if (!targetRow) return 1;

  const rootRect = measureRoot.getBoundingClientRect();
  const rowRect = targetRow.getBoundingClientRect();
  const offsetPx = Math.max(0, rowRect.top - rootRect.top);
  const pageHeightPx = measureMmInPx(A4_PRINTABLE_HEIGHT_MM);
  if (pageHeightPx <= 0) return 1;

  return Math.max(1, Math.floor(offsetPx / pageHeightPx) + 1);
}
