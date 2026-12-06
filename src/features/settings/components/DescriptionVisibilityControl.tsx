import React, { useEffect, useState } from 'react';
import { uniq } from 'es-toolkit';
import { TYPE_MAP, contentBadgeClass } from '@/lib/constants/type-maps';
import { ChevronUp, ChevronDown } from '@/components/ui/icons';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { Segmented } from '@/components/ui/segmented';
import { useLocale } from '@/i18n/LocaleProvider';

export type DescriptionMode = 'all' | 'none' | 'custom';

interface DescriptionVisibilityControlProps {
  /** adapte les libellés : réglage à l'écran vs dans le PDF */
  context: 'screen' | 'print';
  mode: DescriptionMode;
  types: string[];
  onChange: (next: { mode: DescriptionMode; types: string[] }) => void;
  className?: string;
  hideTitle?: boolean;
  /** rangée de réglages : libellé à gauche, segments à droite, sans cadre ni aide */
  inline?: boolean;
}

/** types de contenu descriptibles (dédupliqués depuis TYPE_MAP) */
const getUniqueTypes = (): string[] => uniq(Object.values(TYPE_MAP));

/** sélection par défaut lorsqu'on bascule en mode « Sélection » sans choix préalable */
const DEFAULT_SELECTED = ['exemple', 'application'];

/**
 * Contrôle COMPLET de visibilité des descriptions (Afficher / Masquer / Sélection par type).
 * Composant contrôlé : le parent détient la valeur et décide de la persistance
 * (live pour l'impression, au Save pour la gestion des chapitres).
 */
export const DescriptionVisibilityControl: React.FC<DescriptionVisibilityControlProps> = ({
  context,
  mode,
  types,
  onChange,
  className,
  hideTitle = false,
  inline = false,
}) => {
  const { t } = useLocale();
  const [showTypes, setShowTypes] = useState(mode === 'custom');
  const uniqueTypes = getUniqueTypes();

  // Le mode peut changer depuis le parent (chargement des préférences,
  // synchronisation cloud ou changement de classe) : le panneau interne doit
  // rester aligné avec la valeur contrôlée.
  useEffect(() => {
    setShowTypes(mode === 'custom');
  }, [mode]);

  const handleModeChange = (next: DescriptionMode) => {
    const nextTypes =
      next === 'all' ? uniqueTypes : next === 'none' ? [] : types.length > 0 ? types : DEFAULT_SELECTED;
    setShowTypes(next === 'custom');
    onChange({ mode: next, types: nextTypes });
  };

  const handleTypeToggle = (type: string) => {
    const nextTypes = types.includes(type) ? types.filter(t => t !== type) : [...types, type];
    const nextMode: DescriptionMode =
      nextTypes.length === 0 ? 'none' : nextTypes.length === uniqueTypes.length ? 'all' : 'custom';
    onChange({ mode: nextMode, types: nextTypes });
  };

  return (
    <div className={cn(inline ? 'space-y-2' : 'space-y-2 rounded-md border border-border bg-secondary/50 p-3', className)}>
      <div className={inline ? 'print-setting-row' : 'space-y-2'}>
        {!hideTitle && (
          <span className={inline ? 'print-setting-label' : 'block text-xs font-semibold text-foreground/80'}>{t(`descriptionVisibility.${context}.title`)}</span>
        )}
        {/* Même contrôle segmenté que tous les autres réglages */}
        <Segmented<DescriptionMode>
          value={mode}
          onChange={handleModeChange}
          ariaLabel={t(`descriptionVisibility.${context}.title`)}
          className={inline ? undefined : 'grid w-full grid-cols-3'}
          options={(['all', 'none', 'custom'] as const).map(m => ({ value: m, label: t(`descriptionVisibility.mode.${m}`) }))}
        />
      </div>

      {/* Sélection par type (mode custom) */}
      {mode === 'custom' && (
        <div className="space-y-2 pt-1">
          <Button
            type="button"
            variant="outline"
            onClick={() => setShowTypes(v => !v)}
            className="w-full justify-between px-3 py-2 text-start"
          >
            <span className="text-xs font-bold text-muted-foreground">{t('descriptionVisibility.selectedTypes', { count: types.length })}</span>
            {showTypes ? <ChevronUp className="h-4 w-4 text-primary" /> : <ChevronDown className="h-4 w-4 text-primary" />}
          </Button>

          {showTypes && (
            <div className="space-y-2.5">
              <div className="flex flex-wrap justify-center gap-1.5 rounded-md border border-border bg-card p-2">
                {uniqueTypes.map(type => {
                  const isSelected = types.includes(type);
                  return (
                    <Button
                      key={type}
                      type="button"
                      variant={isSelected ? 'secondary' : 'outline'}
                      size="sm"
                      onClick={() => handleTypeToggle(type)}
                      title={t(`contentType.${type}`)}
                      className={`h-auto min-h-7 min-w-[30px] font-document rounded-md px-1.5 py-1 text-[10px] font-bold leading-none tracking-[0.02em] tabular-nums ${
                        isSelected
                          ? `${contentBadgeClass(type)} ring-1 ring-border`
                          : 'border-border/60 bg-secondary/40 text-muted-foreground hover:bg-secondary'
                      }`}
                    >
                      {t(`contentType.short.${type}`)}
                    </Button>
                  );
                })}
              </div>

              <div className="flex items-center justify-between px-1 text-[10px] font-bold text-primary">
                <Button type="button" variant="link" size="sm" onClick={() => onChange({ mode: 'all', types: uniqueTypes })} className="h-auto min-h-8 px-1 py-0.5 text-[11px]">
                  {t('descriptionVisibility.selectAll')}
                </Button>
                <span>|</span>
                <Button type="button" variant="link" size="sm" onClick={() => onChange({ mode: 'none', types: [] })} className="h-auto min-h-8 px-1 py-0.5 text-[11px]">
                  {t('descriptionVisibility.clearAll')}
                </Button>
              </div>
            </div>
          )}
        </div>
      )}

      {!inline && <p className="text-[10px] leading-snug text-muted-foreground/60">{t(`descriptionVisibility.${context}.hint`)}</p>}
    </div>
  );
};
