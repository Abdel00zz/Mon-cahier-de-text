export interface MathSegment {
  text: string;
  math: boolean;
}

const MATH_TOKEN = /(\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|\$(?:\\.|[^$\\\n])+\$)/g;

export function hasMathSyntax(value: unknown): boolean {
  if (typeof value !== 'string' || !value) return false;
  MATH_TOKEN.lastIndex = 0;
  return MATH_TOKEN.test(value);
}

export function hasMathContent(value: unknown): boolean {
  return hasMathSyntax(value);
}

export function splitMathText(raw: unknown): MathSegment[] {
  const input = typeof raw === 'string' ? raw : '';
  if (!input) return [];
  const parts: MathSegment[] = [];
  let last = 0;
  MATH_TOKEN.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = MATH_TOKEN.exec(input)) !== null) {
    const start = match.index;
    if (start > last) {
      parts.push({ text: input.slice(last, start), math: false });
    }
    parts.push({ text: match[0], math: true });
    last = start + match[0].length;
  }
  if (last < input.length) {
    parts.push({ text: input.slice(last), math: false });
  }
  return parts;
}
