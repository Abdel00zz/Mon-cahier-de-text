import type React from 'react';
import type { PrintLineSpacing, PrintTextSize } from '@/features/editor/modals/printModalTypes';

const TEXT_SCALE: Record<PrintTextSize, { body: string; cell: string; description: string; chapter: string }> = {
  s: { body: '8.5pt', cell: '8pt', description: '7.5pt', chapter: '10pt' },
  m: { body: '9.5pt', cell: '9pt', description: '8.2pt', chapter: '11pt' },
  l: { body: '10.5pt', cell: '10pt', description: '9pt', chapter: '12pt' },
};

const SPACING_SCALE: Record<PrintLineSpacing, { line: string; cellPad: string; cellBlock: string; itemGap: string }> = {
  compact: { line: '1.22', cellPad: '2.5pt 4pt', cellBlock: '2pt', itemGap: '1.5pt' },
  normal: { line: '1.34', cellPad: '3.5pt 5pt', cellBlock: '3pt', itemGap: '2.5pt' },
  aere: { line: '1.5', cellPad: '4.5pt 6pt', cellBlock: '4pt', itemGap: '4pt' },
};

export function printLayoutStyle(
  textSize: PrintTextSize = 'm',
  lineSpacing: PrintLineSpacing = 'normal',
): React.CSSProperties {
  const text = TEXT_SCALE[textSize] ?? TEXT_SCALE.m;
  const spacing = SPACING_SCALE[lineSpacing] ?? SPACING_SCALE.normal;
  return {
    '--print-size-body': text.body,
    '--print-size-cell': text.cell,
    '--print-size-description': text.description,
    '--print-size-chapter': text.chapter,
    '--print-spacing-line': spacing.line,
    '--print-spacing-cellPad': spacing.cellPad,
    '--print-cell-block': spacing.cellBlock,
    '--print-spacing-itemGap': spacing.itemGap,
    '--print-ink': '#161616',
    '--print-rule': '#646e78',
    '--print-rule-strong': '#1f2937',
  } as React.CSSProperties;
}
