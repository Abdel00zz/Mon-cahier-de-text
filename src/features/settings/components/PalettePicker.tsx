import React from 'react';
import { Check } from 'lucide-react';
import type { ThemePalette } from '@/types';
import { THEME_PALETTES } from '@/constants/themePalettes';
import { useLocale } from '@/i18n/LocaleProvider';
import './palettePicker.css';

interface PalettePickerProps {
  value: ThemePalette;
  onSelect: (palette: ThemePalette) => void;
}

/** Un aperçu peint avec les vrais jetons du thème (`data-palette-preview`). */
const Swatch: React.FC<{ palette: ThemePalette; dark?: boolean; sample: string; lang: string }> = ({ palette, dark, sample, lang }) => (
  <span className="palette-swatch" data-palette-preview={palette} data-preview-dark={dark ? '' : undefined}>
    <span className="palette-swatch__title" lang={lang}>{sample}</span>
    <span className="palette-swatch__card">
      <span className="palette-swatch__dot" />
      <span className="palette-swatch__line" />
    </span>
  </span>
);

/**
 * Choix du thème : six cartes, chacune montre le thème en clair et en sombre
 * côte à côte, avec un échantillon dans sa police de titres.
 */
export const PalettePicker: React.FC<PalettePickerProps> = ({ value, onSelect }) => {
  const { locale, t } = useLocale();
  const sample = locale === 'ar' ? 'أب' : 'Aa';
  return (
    <div role="group" aria-label={t('settings.appearance.paletteTitle')} className="palette-picker">
      {THEME_PALETTES.map(palette => {
        const active = palette === value;
        return (
          <button
            key={palette}
            type="button"
            aria-pressed={active}
            onClick={() => onSelect(palette)}
            className="palette-choice"
          >
            <span className="palette-choice__preview" aria-hidden="true">
              <Swatch palette={palette} sample={sample} lang={locale} />
              <Swatch palette={palette} dark sample={sample} lang={locale} />
              {active && <span className="palette-choice__check"><Check className="size-3.5 stroke-[2.5]" /></span>}
            </span>
            <span className="palette-choice__name">{t(`settings.appearance.palette.${palette}`)}</span>
            <span className="palette-choice__desc">{t(`settings.appearance.palette.${palette}Desc`)}</span>
          </button>
        );
      })}
    </div>
  );
};
