import type { ContentDirection } from '../../types';

const RTL_CHAR = /[\u0590-\u05FF\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;
const LTR_CHAR = /[A-Za-z\u00C0-\u024F\u0370-\u03FF]/;

const stripNeutral = (text: string): string =>
  text
    .replace(/\$\$[\s\S]*?\$\$/g, ' ')
    .replace(/\$[^$\n]+\$/g, ' ')
    .replace(/\\[A-Za-z]+/g, ' ');

export function detectTextDirection(value: unknown): ContentDirection | null {
  if (typeof value !== 'string') return null;
  const cleaned = stripNeutral(value);
  for (const ch of cleaned) {
    if (RTL_CHAR.test(ch)) return 'rtl';
    if (LTR_CHAR.test(ch)) return 'ltr';
  }
  return null;
}

export function textDirectionAttribute(value: unknown): ContentDirection | undefined {
  return detectTextDirection(value) ?? undefined;
}

export function resolveDocumentDirection(
  source: readonly (string | undefined | null)[] | string | undefined | null,
  second?: ContentDirection | string | undefined | null,
  third?: ContentDirection,
): ContentDirection {
  const texts: (string | undefined | null)[] = Array.isArray(source)
    ? [...source]
    : [source, second === 'rtl' || second === 'ltr' ? undefined : second];
  const fallback: ContentDirection =
    third ?? (second === 'rtl' || second === 'ltr' ? second : 'ltr');

  let rtl = 0;
  let ltr = 0;
  for (const text of texts) {
    if (!text) continue;
    const cleaned = stripNeutral(text);
    for (const ch of cleaned) {
      if (RTL_CHAR.test(ch)) rtl += 1;
      else if (LTR_CHAR.test(ch)) ltr += 1;
    }
  }
  if (rtl === 0 && ltr === 0) return fallback;
  return rtl >= ltr ? 'rtl' : 'ltr';
}

export function bidiIsolate(text: string): string {
  return `\u2068${text}\u2069`;
}

export function ltrIsolate(text: string): string {
  return `\u2066${text}\u2069`;
}
