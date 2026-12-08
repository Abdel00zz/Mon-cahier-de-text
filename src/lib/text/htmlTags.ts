export const SUPPORTED_HTML_TAGS = ['b', 'strong', 'i', 'em', 'u', 'mark', 'br', 'p', 'div', 'ul', 'ol', 'li'] as const;

export function expandHtmlTags(input: string): string {
  if (!input || !input.includes('<')) return input;
  return input
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div)>/gi, '\n')
    .replace(/<(p|div)(?:\s[^>]*)?>/gi, '')
    .replace(/<(?:b|strong)(?:\s[^>]*)?>([\s\S]*?)<\/(?:b|strong)>/gi, '**$1**')
    .replace(/<(?:i|em)(?:\s[^>]*)?>([\s\S]*?)<\/(?:i|em)>/gi, '*$1*')
    .replace(/<u(?:\s[^>]*)?>([\s\S]*?)<\/u>/gi, '++$1++')
    .replace(/<mark(?:\s[^>]*)?>([\s\S]*?)<\/mark>/gi, '==$1==')
    .replace(/<ul(?:\s[^>]*)?>([\s\S]*?)<\/ul>/gi, (_, inner: string) =>
      `\\begin{itemize}\n${inner.replace(/<li(?:\s[^>]*)?>([\s\S]*?)<\/li>/gi, '\\item $1\n')}\\end{itemize}`,
    )
    .replace(/<ol(?:\s[^>]*)?>([\s\S]*?)<\/ol>/gi, (_, inner: string) =>
      `\\begin{enumerate}\n${inner.replace(/<li(?:\s[^>]*)?>([\s\S]*?)<\/li>/gi, '\\item $1\n')}\\end{enumerate}`,
    );
}
