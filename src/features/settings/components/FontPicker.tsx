import React from 'react';
import { Check } from 'lucide-react';
import type { FontPreset } from '@/types';
import { FONT_PRESET_LIST } from '@/constants/fontPresets';
import { useLocale } from '@/i18n/LocaleProvider';
import './fontPicker.css';

interface FontPickerProps {
  value: FontPreset;
  onSelect: (preset: FontPreset) => void;
}

/**
 * Sélecteur de collection typographique du cahier (éditeur, tableau et contenus).
 * Chaque carte affiche un véritable aperçu éditorial rendu dans sa paire
 * (--notebook-display pour les titres de chapitres/sections, --app-font-mono pour
 * les pastilles d'exercice et --notebook-reading pour le corps de leçon).
 */
export const FontPicker: React.FC<FontPickerProps> = ({ value, onSelect }) => {
  const { locale, t } = useLocale();
  const isArabic = locale === 'ar';

  return (
    <div role="group" aria-label={t('settings.appearance.fontTitle')} className="font-picker">
      {FONT_PRESET_LIST.map(preset => {
        const active = preset.id === value;
        const pairLabel = isArabic ? preset.arabicPair : preset.latinPair;
        const specimen = isArabic ? preset.sampleAr : preset.sampleFr;
        const badgeLabel = isArabic ? 'ت 04' : 'EXO 4';

        return (
          <button
            key={preset.id}
            type="button"
            aria-pressed={active}
            data-font-preview={preset.id}
            onClick={() => onSelect(preset.id)}
            className="font-choice"
          >
            <span className="font-choice__head">
              <span className="font-choice__glyph" aria-hidden="true">
                {isArabic ? 'أب' : 'Aa'}
              </span>
              {active && (
                <span className="font-choice__check" aria-hidden="true">
                  <Check className="size-3.5 stroke-[2.5]" />
                </span>
              )}
            </span>

            <span className="font-choice__name">
              {t(`settings.appearance.font.${preset.id}`)}
            </span>

            <span className="font-choice__pair">
              {pairLabel}
            </span>

            <span className="font-choice__sample" lang={isArabic ? 'ar' : 'fr'}>
              <span className="font-choice__badge" dir={isArabic ? 'rtl' : 'ltr'} aria-hidden="true">
                {badgeLabel}
              </span>
              <span className="font-choice__sample-text">{specimen}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
};
