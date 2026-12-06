import { toDisplayText } from './textValue.js';

export interface MathSegment {
  text: string;
  math: boolean;
}

const MATH_TOKEN_RE = /(\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|(?<!\\)\$(?!\$)(?:\\.|[^$\n\\])+(?<!\\)\$)/g;
const QUICK_MATH_CHECK_RE = /(\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|(?<!\\)\$(?!\$)(?:\\.|[^$\n\\])+(?<!\\)\$)/;

export function hasMathSyntax(input: unknown): boolean {
  const text = toDisplayText(input);
  if (!text || (!text.includes('$') && !text.includes('\\(') && !text.includes('\\['))) {
    return false;
  }
  return QUICK_MATH_CHECK_RE.test(text);
}

export function splitMathText(input: unknown): MathSegment[] {
  const text = toDisplayText(input);
  if (!text) return [];
  if (!text.includes('$') && !text.includes('\\(') && !text.includes('\\[')) {
    return [{ text, math: false }];
  }

  const segments: MathSegment[] = [];
  let cursor = 0;

  for (const match of text.matchAll(MATH_TOKEN_RE)) {
    const start = match.index ?? 0;
    const token = match[0];
    if (start > cursor) {
      segments.push({ text: text.slice(cursor, start), math: false });
    }
    segments.push({ text: token, math: true });
    cursor = start + token.length;
  }

  if (cursor < text.length) {
    segments.push({ text: text.slice(cursor), math: false });
  }

  return segments.length > 0 ? segments : [{ text, math: false }];
}

export function hasMathContent(input: unknown, seen = new WeakSet<object>()): boolean {
  if (input === null || input === undefined) return false;
  if (typeof input === 'string') return hasMathSyntax(input);
  if (typeof input !== 'object') return false;
  if (seen.has(input)) return false;
  seen.add(input);

  if (Array.isArray(input)) {
    return input.some(item => hasMathContent(item, seen));
  }

  return Object.values(input as Record<string, unknown>).some(value => hasMathContent(value, seen));
}
