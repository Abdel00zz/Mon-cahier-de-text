import React from 'react';
import { Check } from 'lucide-react';
import type { ContentTypography } from '@/types';
import { CONTENT_TYPOGRAPHIES, CONTENT_TYPOGRAPHY_FAMILIES, DEFAULT_CONTENT_TYPOGRAPHY } from '@/constants/contentTypography';
import { useLocale } from '@/i18n/LocaleProvider';
import './typographyPicker.css';

interface TypographyPickerProps {
  value: ContentTypography;
  onSelect: (typography: ContentTypography) => void;
}

/**
 * Choix du style typographique du contenu : six cartes, chacune composée dans
 * ses propres polices (`data-typography-preview`, `typography.css`) — titre et
 * texte, en latin et en arabe — avec le nom des familles en dessous.
 */
export const TypographyPicker: React.FC<TypographyPickerProps> = ({ value, onSelect }) => {
  const { locale, t } = useLocale();
  const crossSample = locale === 'ar' ? 'Définition' : 'تعريف';
  return (
    <div role="group" aria-label={t('settings.appearance.typographyTitle')} className="typography-picker">
      {CONTENT_TYPOGRAPHIES.map(style => {
        const active = style === value;
        const families = CONTENT_TYPOGRAPHY_FAMILIES[style];
        const latin = families.latinDisplay === families.latinBody ? families.latinBody : `${families.latinDisplay} · ${families.latinBody}`;
        const arabic = `${families.arabicDisplay} · ${families.arabicBody}`;
        return (
          <button
            key={style}
            type="button"
            aria-pressed={active}
            onClick={() => onSelect(style)}
            className="typography-choice"
          >
            <span className="typography-choice__preview" data-typography-preview={style} aria-hidden="true">
              <span className="typography-choice__title"><bdi lang="fr">Aa</bdi> <bdi lang="ar">أب</bdi></span>
              <span className="typography-choice__body">
                <bdi lang={locale}>{t('settings.appearance.typographySample')}</bdi> <bdi lang={locale === 'ar' ? 'fr' : 'ar'}>{crossSample}</bdi>
              </span>
              {active && <span className="typography-choice__check"><Check className="size-3.5 stroke-[2.5]" /></span>}
            </span>
            <span className="typography-choice__name">
              <span>{t(`settings.appearance.typography.${style}`)}</span>
              {style === DEFAULT_CONTENT_TYPOGRAPHY && <span className="typography-choice__default">{t('settings.appearance.typographyDefault')}</span>}
            </span>
            <span className="typography-choice__fonts" dir="ltr" title={`${latin} / ${arabic}`}>
              <span>{latin}</span>
              <span>{arabic}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
};
