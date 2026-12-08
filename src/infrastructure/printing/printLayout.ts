import type React from 'react';

const TEXT_SIZE_SCALE: Record<'s' | 'm' | 'l', string> = {
    s: '0.88',
    m: '1',
    l: '1.12',
};

const LINE_SPACING_SCALE: Record<'compact' | 'normal' | 'aere', string> = {
    compact: '1.25',
    normal: '1.45',
    aere: '1.7',
};

export function printLayoutStyle(
    textSize: 's' | 'm' | 'l' = 'm',
    lineSpacing: 'compact' | 'normal' | 'aere' = 'normal',
): React.CSSProperties {
    return {
        ['--print-text-scale' as string]: TEXT_SIZE_SCALE[textSize] ?? '1',
        ['--print-line-height' as string]: LINE_SPACING_SCALE[lineSpacing] ?? '1.45',
    };
}
