import { directionProse } from './directionProse.js';
import { toDisplayText } from './textValue.js';

export type TextDirection = 'ltr' | 'rtl';

const RTL_STRONG = /[\u0590-\u05FF\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;
const LTR_STRONG = /[A-Za-z\u00C0-\u00D6\u00D8-\u00F6\u00F8-\u024F\u1E00-\u1EFF]/;

const FSI = '\u2068';
const LRI = '\u2066';
const PDI = '\u2069';

export function detectTextDirection(input: unknown): TextDirection | undefined {
  const raw = toDisplayText(input);
  if (!raw) return undefined;

  const prose = directionProse(raw);
  const sample = prose || raw;

  for (const ch of sample) {
    if (RTL_STRONG.test(ch)) return 'rtl';
    if (LTR_STRONG.test(ch)) return 'ltr';
  }

  return undefined;
}

export function textDirectionAttribute(input: unknown): TextDirection | undefined {
  return detectTextDirection(input);
}

export function resolveDocumentDirection(
  source: unknown,
  title?: unknown,
  fallback: TextDirection = 'ltr',
): TextDirection {
  return detectTextDirection(source) ?? detectTextDirection(title) ?? fallback;
}

export function bidiIsolate(text: string): string {
  if (!text) return '';
  return `${FSI}${text}${PDI}`;
}

export function ltrIsolate(text: string): string {
  if (!text) return '';
  return `${LRI}${text}${PDI}`;
}
