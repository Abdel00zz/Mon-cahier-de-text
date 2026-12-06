const DISPLAY_DOLLAR_RE = /\$\$[\s\S]*?\$\$/g;
const BRACKET_MATH_RE = /\\\[[\s\S]*?\\\]/g;
const PAREN_MATH_RE = /\\\([\s\S]*?\\\)/g;
const INLINE_DOLLAR_RE = /(?<!\\)\$(?!\$)(?:\\.|[^$\\\n])+(?<!\\)\$/g;
const BAREME_RE = /\[\[[^\]\n]{1,32}\]\]/g;
const COLOR_TAG_RE = /\[\/?color(?::[^\]]+)?\]/gi;
const LATEX_ENV_RE = /\\(?:begin|end)\{[^}]*\}(?:\{[^{}]*\})?/g;
const LATEX_CMD_RE = /\\[a-zA-Z]+\*?/g;
const HTML_TAG_RE = /<\/?[a-zA-Z][^>\n]*>/g;
const MARKDOWN_SYNTAX_RE = /^[ \t]*#{1,6}[ \t]+|[ \t]*(?:\*{1,3}|\+{2}|={2}|`+)/gm;

export function directionProse(text: string): string {
  if (!text) return '';
  return text
    .replace(DISPLAY_DOLLAR_RE, ' ')
    .replace(BRACKET_MATH_RE, ' ')
    .replace(PAREN_MATH_RE, ' ')
    .replace(INLINE_DOLLAR_RE, ' ')
    .replace(BAREME_RE, ' ')
    .replace(COLOR_TAG_RE, ' ')
    .replace(LATEX_ENV_RE, ' ')
    .replace(LATEX_CMD_RE, ' ')
    .replace(HTML_TAG_RE, ' ')
    .replace(MARKDOWN_SYNTAX_RE, ' ')
    .trim();
}
