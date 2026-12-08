/**
 * Utilities for `==highlighted==` text markers and math highlighting.
 */
export function highlightOpenAt(text: string, index: number): boolean {
  return text.startsWith('==', index) && text[index + 2] !== '=';
}

export function findHighlightOpen(text: string, fromIndex = 0): number {
  let idx = text.indexOf('==', fromIndex);
  while (idx !== -1) {
    if (text[idx + 2] !== '=') return idx;
    idx = text.indexOf('==', idx + 3);
  }
  return -1;
}

export function findHighlightClose(text: string, fromIndex = 0): number {
  let idx = text.indexOf('==', fromIndex);
  while (idx !== -1) {
    if (text[idx + 2] !== '=') return idx;
    idx = text.indexOf('==', idx + 3);
  }
  return -1;
}

export function toggleHighlight(
  value: string,
  start: number,
  end: number,
): { value: string; start: number; end: number } {
  if (start >= 2 && value.slice(start - 2, start) === '==' && value.slice(end, end + 2) === '==') {
    const next = `${value.slice(0, start - 2)}${value.slice(start, end)}${value.slice(end + 2)}`;
    return { value: next, start: start - 2, end: end - 2 };
  }
  const selected = value.slice(start, end);
  if (selected.startsWith('==') && selected.endsWith('==') && selected.length >= 4) {
    const inner = selected.slice(2, -2);
    const next = `${value.slice(0, start)}${inner}${value.slice(end)}`;
    return { value: next, start, end: start + inner.length };
  }
  const next = `${value.slice(0, start)}==${selected}==${value.slice(end)}`;
  return { value: next, start: start + 2, end: end + 2 };
}

export function highlightMathSource(source: string, _displayMode?: boolean): string {
  return source;
}

export function stripHighlightMarkers(text: string): string {
  return text.replace(/==([^=]+)==/g, '$1');
}

export function hasHighlightMarkers(text: string): boolean {
  return /==[^=]+==/.test(text);
}
