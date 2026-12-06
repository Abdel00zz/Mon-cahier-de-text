export function listViewport(
  rectTop: number,
  rectHeight: number,
  viewportHeight: number,
  scrollMargin = 0,
): { top: number; height: number } {
  const effectiveTop = Math.max(0, scrollMargin - rectTop);
  const visibleBottom = Math.min(rectHeight, viewportHeight - rectTop);
  const height = Math.max(0, visibleBottom - effectiveTop);
  return { top: effectiveTop, height };
}

function lowerBound(offsets: readonly number[], target: number): number {
  let low = 0;
  let high = offsets.length - 1;
  while (low < high) {
    const mid = (low + high + 1) >> 1;
    if (offsets[mid] <= target) {
      low = mid;
    } else {
      high = mid - 1;
    }
  }
  return low;
}

export function visibleRange(
  offsets: readonly number[],
  top: number,
  height: number,
  overscan = 12,
): { start: number; end: number } {
  const count = Math.max(0, offsets.length - 1);
  if (count === 0) return { start: 0, end: -1 };

  const bottom = top + Math.max(0, height);
  const firstVisible = Math.min(count - 1, lowerBound(offsets, Math.max(0, top)));
  const lastVisible = Math.min(count - 1, lowerBound(offsets, Math.max(0, bottom)));

  return {
    start: Math.max(0, firstVisible - overscan),
    end: Math.min(count - 1, lastVisible + overscan),
  };
}
