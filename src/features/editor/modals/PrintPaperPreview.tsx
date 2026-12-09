import React from 'react';
import { useLocale } from '@/i18n/LocaleProvider';
import type { PrintOptions } from './printModalTypes';

/** Teintes des étiquettes de l'aperçu, dans l'ordre des familles du cahier. */
const TONES = ['blue', 'red', 'green', 'green', 'red', 'blue', 'green'] as const;
const ROWS_BY_DENSITY: Record<string, number> = { 'compact-s': 7, 'compact-m': 6, 'normal-s': 6, 'normal-m': 5, 'aere-s': 5, 'compact-l': 5, 'normal-l': 4, 'aere-m': 4, 'aere-l': 3, 'compact-xl': 4, 'normal-xl': 3, 'aere-xl': 3 };

/**
 * Première page du document, en miniature : chaque réglage se voit avant de
 * lancer l'impression (en-tête, taille, interligne, descriptions, couleurs,
 * numéro de page). Schéma décoratif : les lecteurs d'écran l'ignorent.
 */
export const PrintPaperPreview: React.FC<{ options: Required<PrintOptions>; descriptions: boolean }> = ({ options, descriptions }) => {
  const { t, isRtl } = useLocale();
  const rows = ROWS_BY_DENSITY[`${options.lineSpacing}-${options.textSize}`] - (options.headerMode === 'none' ? 0 : 1);
  return (
    <figure className="print-preview" aria-hidden="true">
      <div
        className="print-preview-sheet"
        dir={isRtl ? 'rtl' : 'ltr'}
        data-size={options.textSize}
        data-spacing={options.lineSpacing}
        data-color={options.colorContent || undefined}
      >
        {options.headerMode !== 'none' && (
          <div className="print-preview-header">
            <i className="w-3/4" /><i className="print-preview-title" />
            <div className="print-preview-meta"><i /><i /></div>
          </div>
        )}
        <div className="print-preview-table">
          <div className="print-preview-thead"><i /><i /><i /></div>
          <div className="print-preview-row print-preview-row--chapter"><span /><span><i className="mx-auto w-1/2" /></span><span /></div>
          {Array.from({ length: Math.max(rows, 2) }, (_, index) => (
            <div key={index} className="print-preview-row">
              <span><i className="print-preview-date" /></span>
              <span>
                <span className="print-preview-item"><b data-tone={TONES[index % TONES.length]} /><i style={{ width: `${48 + ((index * 17) % 34)}%` }} /></span>
                {descriptions && <><i className="w-11/12" /><i style={{ width: `${55 + ((index * 23) % 30)}%` }} /></>}
              </span>
              <span />
            </div>
          ))}
        </div>
        <div className="print-preview-foot">
          <div className="print-preview-sign"><i /><i /></div>
          {options.pageNumbers && <span className="print-preview-number">1</span>}
        </div>
      </div>
      <figcaption>{t('print.previewCaption')}</figcaption>
    </figure>
  );
};
