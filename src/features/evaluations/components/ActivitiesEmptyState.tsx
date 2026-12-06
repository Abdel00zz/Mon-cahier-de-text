import React from 'react';
import { Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useLocale } from '@/i18n/LocaleProvider';
import { SchedulePlanningIllustration } from '@/components/ui/DynamicIllustration';

/*
 * L'ÉTAT VIDE DE L'ÉCRAN DES ÉVALUATIONS.
 *
 * Aucune surface vide passive (charte §3) : l'illustration, le message
 * d'orientation et le bouton d'action sont TOUJOURS ensemble. Deux tailles :
 * complète (zone entière vide) et compacte (une seule nature sans élément),
 * pour que la même invitation garde le même dessin à toutes les échelles.
 */
export const ActivitiesEmptyState: React.FC<{ onCreate?: () => void; compact?: boolean }> = ({ onCreate, compact = false }) => {
  const { t } = useLocale();
  return (
    <div className={`flex flex-col items-center border border-dashed border-border bg-card/40 text-center ${compact ? 'gap-2 rounded-lg px-4 py-3.5' : 'rounded-xl px-4 py-7'}`}>
      {!compact && <SchedulePlanningIllustration size={120} className="mb-2" />}
      <h4 className="text-sm font-bold text-foreground">{t('evaluations.activitiesEmptyTitle')}</h4>
      <p className="mt-1.5 max-w-md text-xs leading-relaxed text-muted-foreground text-pretty">
        {t('evaluations.activitiesEmptyHint')}
      </p>
      {onCreate && (
        <Button type="button" size="sm" onClick={onCreate} className="mt-3.5">
          <Plus className="h-4 w-4 stroke-[2.2]" />
          {t('evaluations.addActivity')}
        </Button>
      )}
    </div>
  );
};
