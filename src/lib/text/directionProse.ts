export function directionProse(text: string): string {
  if (!text) return '';
  return text
    .replace(/\$\$[\s\S]*?\$\$/g, ' ')
    .replace(/\$[^$\n]+\$/g, ' ')
    .replace(/\\(?:begin|end)\{[^}]+\}/g, ' ')
    .replace(/\\[A-Za-z]+\*?(?:\[[^\]]*\])?/g, ' ')
    .replace(/\[\[[^\]]*\]\]/g, ' ')
    .replace(/\[color:[^\]]*\]|\[\/color\]/g, ' ')
    .trim();
}
