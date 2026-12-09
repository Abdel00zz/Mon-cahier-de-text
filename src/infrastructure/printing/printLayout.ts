import type { CSSProperties } from 'react';
import type { PrintPrefs } from './printMeta';

/* Tailles par palier (corps du texte : 9, 10, 11, 12 pt), usage interne au module. */
const PRINT_TEXT_SIZES = {
  s: { body: '9pt', cell: '8.5pt', description: '8pt', chapter: '11pt' },
  m: { body: '10pt', cell: '9.5pt', description: '9pt', chapter: '12pt' },
  l: { body: '11pt', cell: '10.5pt', description: '10pt', chapter: '13pt' },
  xl: { body: '12pt', cell: '11.5pt', description: '11pt', chapter: '14pt' },
} as const;
const SPACINGS = {
  compact: { line: 1.25, cellPad: '1.5pt 4pt', cellBlock: '1.5pt', itemGap: '1.5pt' },
  normal: { line: 1.4, cellPad: '3pt 4pt', cellBlock: '3pt', itemGap: '3pt' },
  aere: { line: 1.6, cellPad: '5pt 5pt', cellBlock: '5pt', itemGap: '5pt' },
} as const;

export function printLayoutStyle(textSize: PrintPrefs['textSize'], lineSpacing: PrintPrefs['lineSpacing']): CSSProperties {
  const sizes = PRINT_TEXT_SIZES[textSize] ?? PRINT_TEXT_SIZES.m;
  const spacing = SPACINGS[lineSpacing] ?? SPACINGS.normal;
  return Object.fromEntries([
    ...Object.entries(sizes).map(([key, value]) => [`--print-size-${key}`, value]),
    ...Object.entries(spacing).map(([key, value]) => [key === 'cellBlock' ? '--print-cell-block' : `--print-spacing-${key}`, value]),
  ]) as CSSProperties;
}
