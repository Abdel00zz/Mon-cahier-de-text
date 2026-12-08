export function listViewport(
  rectTop: number,
  rectHeight: number,
  windowHeight: number,
  scrollMargin = 0,
): { top: number; height: number } {
  const top = Math.max(0, -rectTop - scrollMargin);
  const visibleBottom = Math.min(rectHeight, windowHeight - rectTop);
  const height = Math.max(0, visibleBottom - Math.max(0, -rectTop));
  return { top, height: height || windowHeight };
}

export function visibleRange(
  offsets: readonly number[],
  viewportTop: number,
  viewportHeight: number,
  overscan = 8,
): { start: number; end: number } {
  const count = Math.max(0, offsets.length - 1);
  if (count === 0) return { start: 0, end: -1 };

  const bottom = viewportTop + viewportHeight;
  let start = 0;
  while (start < count - 1 && offsets[start + 1] < viewportTop) {
    start += 1;
  }
  let end = start;
  while (end < count - 1 && offsets[end + 1] < bottom) {
    end += 1;
  }

  return {
    start: Math.max(0, start - overscan),
    end: Math.min(count - 1, end + overscan),
  };
}
