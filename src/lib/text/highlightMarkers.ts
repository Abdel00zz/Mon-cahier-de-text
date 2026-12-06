const isWhitespace = (ch: string | undefined): boolean => Boolean(ch && /\s/.test(ch));

export function highlightOpenAt(text: string, index: number): boolean {
  if (index < 0 || index + 1 >= text.length) return false;
  if (text[index] !== '=' || text[index + 1] !== '=') return false;
  if (text[index - 1] === '=' || text[index + 2] === '=') return false;
  const nextChar = text[index + 2];
  return Boolean(nextChar && !isWhitespace(nextChar) && nextChar !== '=');
}

export function highlightCloseAt(text: string, index: number): boolean {
  if (index <= 0 || index + 1 >= text.length) return false;
  if (text[index] !== '=' || text[index + 1] !== '=') return false;
  if (text[index - 1] === '=' || text[index + 2] === '=') return false;
  const prevChar = text[index - 1];
  return Boolean(prevChar && !isWhitespace(prevChar) && prevChar !== '=');
}

export function findHighlightOpen(segment: string, from = 0): number {
  for (let i = Math.max(0, from); i <= segment.length - 2; i += 1) {
    if (highlightOpenAt(segment, i)) return i;
  }
  return -1;
}

export function findHighlightClose(segment: string, from: number): number {
  for (let i = Math.max(0, from); i <= segment.length - 2; i += 1) {
    if (segment[i] === '\n') return -1;
    if (highlightCloseAt(segment, i)) return i;
  }
  return -1;
}

export function toggleHighlight(
  value: string,
  start: number,
  end: number,
): { value: string; start: number; end: number } {
  if (end <= start) return { value, start, end };

  const selected = value.slice(start, end);
  if (!selected.trim()) return { value, start, end };

  // Case 1: selection already wrapped inside surrounding ==...== markers
  if (
    start >= 2 &&
    value.slice(start - 2, start) === '==' &&
    value.slice(end, end + 2) === '==' &&
    highlightOpenAt(value, start - 2) &&
    highlightCloseAt(value, end)
  ) {
    const nextValue = `${value.slice(0, start - 2)}${selected}${value.slice(end + 2)}`;
    return { value: nextValue, start: start - 2, end: end - 2 };
  }

  // Case 2: selection includes opening and closing ==...==
  if (
    selected.length >= 5 &&
    highlightOpenAt(selected, 0) &&
    findHighlightClose(selected, 2) === selected.length - 2
  ) {
    const inner = selected.slice(2, -2);
    const nextValue = `${value.slice(0, start)}${inner}${value.slice(end)}`;
    return { value: nextValue, start, end: start + inner.length };
  }

  // Trim outer whitespace from selection so == adheres cleanly to text
  const leadingSpaces = selected.length - selected.trimStart().length;
  const trailingSpaces = selected.length - selected.trimEnd().length;
  const innerStart = start + leadingSpaces;
  const innerEnd = end - trailingSpaces;
  const core = value.slice(innerStart, innerEnd);
  if (!core) return { value, start, end };

  const nextValue = `${value.slice(0, innerStart)}==${core}==${value.slice(innerEnd)}`;
  return { value: nextValue, start: innerStart + 2, end: innerStart + 2 + core.length };
}

export function highlightMathSource(tex: string, displayMode: boolean): string {
  if (!tex || !tex.includes('==')) return tex;

  let out = '';
  let cursor = 0;

  while (cursor < tex.length) {
    const open = findHighlightOpen(tex, cursor);
    if (open < 0) {
      out += tex.slice(cursor);
      break;
    }
    const close = findHighlightClose(tex, open + 2);
    if (close < 0) {
      out += tex.slice(cursor);
      break;
    }
    out += tex.slice(cursor, open);
    const inner = tex.slice(open + 2, close);
    out += displayMode
      ? `\\colorbox{#fef08a}{$\\displaystyle ${inner}$}`
      : `\\colorbox{#fef08a}{$${inner}$}`;
    cursor = close + 2;
  }

  return out;
}
