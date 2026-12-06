export const SUPPORTED_HTML_TAGS = [
  'b',
  'strong',
  'i',
  'em',
  'u',
  'mark',
  'br',
  'p',
  'ul',
  'ol',
  'li',
  'h1',
  'h2',
  'h3',
] as const;

export function expandHtmlTags(source: string): string {
  if (!source || !source.includes('<')) return source;

  let out = source
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<p\b[^>]*>/gi, '')
    .replace(/<\/p>/gi, '\n\n')
    .replace(/<h1\b[^>]*>([\s\S]*?)<\/h1>/gi, (_m, inner: string) => `\n# ${inner.trim()}\n`)
    .replace(/<h2\b[^>]*>([\s\S]*?)<\/h2>/gi, (_m, inner: string) => `\n## ${inner.trim()}\n`)
    .replace(/<h3\b[^>]*>([\s\S]*?)<\/h3>/gi, (_m, inner: string) => `\n### ${inner.trim()}\n`)
    .replace(/<ul\b[^>]*>/gi, '\n\\begin{itemize}\n')
    .replace(/<\/ul>/gi, '\n\\end{itemize}\n')
    .replace(/<ol\b[^>]*>/gi, '\n\\begin{enumerate}\n')
    .replace(/<\/ol>/gi, '\n\\end{enumerate}\n')
    .replace(/<li\b[^>]*>/gi, '\n\\item ')
    .replace(/<\/li>/gi, '');

  for (let pass = 0; pass < 8; pass += 1) {
    const prev = out;
    out = out
      .replace(/<(?:b|strong)\b[^>]*>([\s\S]*?)<\/(?:b|strong)>/gi, '**$1**')
      .replace(/<(?:i|em)\b[^>]*>([\s\S]*?)<\/(?:i|em)>/gi, '*$1*')
      .replace(/<u\b[^>]*>([\s\S]*?)<\/u>/gi, '++$1++')
      .replace(/<mark\b[^>]*>([\s\S]*?)<\/mark>/gi, '==$1==');
    if (out === prev) break;
  }

  return out;
}
