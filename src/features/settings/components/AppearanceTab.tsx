import React from 'react';
import { Sun, Moon, Laptop, Globe, Type } from '@/components/ui/icons';
import { AppConfig, AppLocale, AppTextSize, ThemeMode } from '@/types';
import { useLocale } from '@/i18n/LocaleProvider';
import { localeMetadata } from '@/i18n/messages';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { SettingsPanel, SettingsSection, settingsChoiceClass } from './SettingsPrimitives';

interface AppearanceTabProps {
  config: AppConfig;
  onConfigChange: (newConfig: Partial<AppConfig>) => void;
}

/** Les quatre seuls crans de densité, du plus compact au plus lisible. */
const TEXT_SIZES: AppTextSize[] = ['sm', 'md', 'lg', 'xl'];

/** Exemple affiché dans chaque cran (le rendu suit la taille réelle du CSS). */
const TEXT_SIZE_SAMPLE: Record<AppTextSize, string> = {
  sm: '0.94rem',
  md: '1.05rem',
  lg: '1.18rem',
  xl: '1.3rem',
};

const THEME_OPTIONS: { id: ThemeMode; icon: React.ComponentType<{ className?: string }>; labelKey: string }[] = [
  { id: 'light', icon: Sun, labelKey: 'settings.appearance.themeLight' },
  { id: 'dark', icon: Moon, labelKey: 'settings.appearance.themeDark' },
  { id: 'system', icon: Laptop, labelKey: 'settings.appearance.themeSystem' },
];

const INTERFACE_LOCALES = localeMetadata.filter(option => option.value === 'fr' || option.value === 'ar');

/**
 * Onglet « Apparence » : thème, taille du texte et langue de l'interface.
 */
export const AppearanceTab: React.FC<AppearanceTabProps> = ({ config, onConfigChange }) => {
  const { locale, t } = useLocale();
  const currentTheme: ThemeMode = config.theme || 'light';
  const currentTextSize: AppTextSize = config.appTextSize || 'md';
  const currentLocale = config.applicationLocale ?? locale;
  const isDefault = currentTheme === 'light' && currentTextSize === 'md';

  return (
    <SettingsPanel title={t('settings.item.appearance')}>
      {/* Carte 1 : Thème et mode d'affichage */}
      <SettingsSection
        title={t('settings.appearance.themeTitle')}
        icon={Sun}
        action={
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => onConfigChange({ theme: 'light', appTextSize: 'md' })}
            disabled={isDefault}
            className="text-muted-foreground hover:text-foreground"
          >
            {t('settings.appearance.resetDefaults')}
          </Button>
        }
      >
        <div role="group" aria-label={t('settings.appearance.themeTitle')} className="grid grid-cols-2 gap-2.5 pt-0.5">
          {THEME_OPTIONS.map(({ id, icon: Icon, labelKey }) => (
            <Button
              key={id}
              type="button"
              variant={currentTheme === id ? 'secondary' : 'outline'}
              aria-pressed={currentTheme === id}
              onClick={() => onConfigChange({ theme: id })}
              className={cn(
                settingsChoiceClass(currentTheme === id),
                'h-auto min-w-0 gap-2 whitespace-normal px-3 rounded-lg'
              )}
            >
              <Icon className="size-4.5 shrink-0 stroke-[1.75]" />
              <span className="min-w-0 text-sm font-medium leading-snug">{t(labelKey)}</span>
            </Button>
          ))}
        </div>
      </SettingsSection>

      {/* Carte 2 : Taille du texte */}
      <SettingsSection
        title={t('settings.appearance.textSizeTitle')}
        hint={t('settings.appearance.textSizeDesc')}
        icon={Type}
      >
        <div role="group" aria-label={t('settings.appearance.textSizeTitle')} className="grid grid-cols-2 gap-2.5 pt-0.5">
          {TEXT_SIZES.map(size => (
            <Button
              key={size}
              type="button"
              variant={currentTextSize === size ? 'secondary' : 'outline'}
              aria-pressed={currentTextSize === size}
              onClick={() => onConfigChange({ appTextSize: size })}
              className={cn(settingsChoiceClass(currentTextSize === size), 'h-auto flex-col gap-1.5 py-3 rounded-lg')}
            >
              <span
                aria-hidden="true"
                className="flex flex-wrap justify-center gap-x-1.5 font-bold leading-relaxed text-foreground"
                style={{ fontSize: TEXT_SIZE_SAMPLE[size] }}
              >
                <bdi lang="ar">درس</bdi>
                <bdi lang="fr">Leçon</bdi>
              </span>
              <span className="text-xs text-muted-foreground font-medium">{t(`settings.appearance.textSize.${size}`)}</span>
            </Button>
          ))}
        </div>
      </SettingsSection>

      {/* Carte 3 : Langue de l'interface. Le titre de section nomme déjà la
          langue : la ligne ne répète pas « langue de l'interface ». */}
      <SettingsSection title={t('language.settings.title')} icon={Globe}>
        <div role="group" aria-label={t('language.settings.title')} className="grid grid-cols-2 gap-2.5">
          {INTERFACE_LOCALES.map(option => (
            <Button
              key={option.value}
              type="button"
              variant={currentLocale === option.value ? 'secondary' : 'outline'}
              aria-pressed={currentLocale === option.value}
              onClick={() => onConfigChange({ applicationLocale: option.value as AppLocale })}
              className={cn(
                settingsChoiceClass(currentLocale === option.value),
                'min-h-11 px-4 rounded-lg text-sm font-medium'
              )}
            >
              <span lang={option.value}>{option.nativeName}</span>
            </Button>
          ))}
        </div>
      </SettingsSection>
    </SettingsPanel>
  );
};
