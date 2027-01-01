import { type FC } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { hapticFeedback } from '@/hooks/useHapticFeedback';
import { FileText, CheckSquare, Lightbulb, Users, CalendarCheck, Eye } from 'lucide-react';
import type { AppLocale, Cycle } from '@/types';
import type { NotebookDocumentPreview } from '@/domain/evaluations/assessmentSync';
import { removeHomeworkFromRemark, replaceOrInsertHomeworkInRemark } from '@/domain/evaluations/homeworkNumbering';
import { isKindOffered } from '@/domain/evaluations/kindAvailability';
import {
  PEDAGOGICAL_ACTIVITIES,
  activityShortLabel,
  addActivityLine,
  remarkHasActivity,
  removeActivityLines,
  type SessionActivityType,
} from '@/domain/evaluations/pedagogicalActivities';
import { ContextualDescriptionEditor } from './ContextualDescriptionEditor';
import { renderDescriptionWithBold } from '@/components/typography/textFormat';
import { MathText } from '@/components/ui/math-text';

const triggerHaptic = () => hapticFeedback.impact('light');

/**
 * Pictogrammes des activités : la seule part « écran » du catalogue.
 * Les libellés et les synonymes vivent dans le domaine
 * (`domain/evaluations/pedagogicalActivities`), partagés et testables.
 */
const ACTIVITY_ICONS: Record<SessionActivityType, React.ComponentType<{ className?: string }>> = {
  controle_cahiers: CheckSquare,
  remediation: Lightbulb,
  soutien: Users,
  rattrapage: CalendarCheck,
};

interface RemarqueSimplifieeProps {
  remark: string;
  onRemarkChange: (newRemark: string) => void;
  textareaRef: React.RefObject<HTMLTextAreaElement | null>;
  fieldDir: 'auto' | 'rtl' | 'ltr';
  placeholder: string;
  hasHomework: boolean;
  activeHomeworkNum: number;
  detectedHomeworkNum: number | null;
  chronologicalNumForDate: number;
  resolvedDocs?: readonly NotebookDocumentPreview[];
  onOpenDocumentPreview?: (preview: NotebookDocumentPreview) => void;
  locale: string;
  isRtl: boolean;
  cycle?: Cycle;
  classLevel?: string;
  t: (key: string, values?: Record<string, string | number>) => string;
}

/** Remarque d'une séance : pastilles d'activités, texte libre et aperçu composé. */
export const RemarqueSimplifiee: FC<RemarqueSimplifieeProps> = ({
  remark,
  onRemarkChange,
  textareaRef,
  fieldDir,
  placeholder,
  hasHomework,
  activeHomeworkNum,
  resolvedDocs,
  onOpenDocumentPreview,
  locale,
  isRtl,
  cycle,
  classLevel,
  t,
}) => {
  const charCount = remark.length;

  const handleClear = () => {
    triggerHaptic();
    onRemarkChange('');
  };

  return (
    <div className="space-y-3.5">
      {/* Section des activités pédagogiques & prévisualisation */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground/75 ps-0.5 font-sans">
            {t('remark.pedagogicalActivities')}
          </span>
          <div className="flex items-center gap-3">
            {resolvedDocs && resolvedDocs.length > 0 && onOpenDocumentPreview && (
              <div className="flex items-center gap-1.5 flex-wrap">
                {resolvedDocs.map(preview => (
                  <motion.button
                    key={preview.assessmentId}
                    type="button"
                    whileTap={{ scale: 0.95 }}
                    onClick={() => { triggerHaptic(); onOpenDocumentPreview(preview); }}
                    className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg border border-border/80 bg-muted/40 hover:bg-muted text-xs font-semibold text-foreground transition-all cursor-pointer shadow-2xs"
                    title={t('documentPreview.openAria', { title: preview.title })}
                  >
                    <Eye className="size-3 text-muted-foreground" />
                    <span dir="auto" className="truncate max-w-[130px]">{preview.title}</span>
                    <span className="text-[10px] text-muted-foreground">
                      ({isRtl ? 'معاينة' : 'Aperçu'})
                    </span>
                  </motion.button>
                ))}
              </div>
            )}
            <AnimatePresence>
              {remark ? (
                <motion.button
                  type="button"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  onClick={handleClear}
                  className="remark-clear-btn"
                  title={t('common.delete')}
                >
                  <span>{locale === 'ar' ? 'مسح' : locale === 'en' ? 'Clear' : 'Effacer'}</span>
                </motion.button>
              ) : null}
            </AnimatePresence>
          </div>
        </div>

        {/* Action Dock : Puces sans bordures agressives, beige doux par défaut, sans icône de validation */}
        <div className="remark-chips-grid">
          {/* Devoir maison avec numérotation chronologique (toggle simple) */}
          <motion.button
            type="button"
            data-selected={hasHomework}
            whileTap={{ scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 500, damping: 28 }}
            onClick={() => {
              triggerHaptic();
              if (hasHomework) {
                onRemarkChange(removeHomeworkFromRemark(remark));
              } else {
                const dmText = t('remark.devoirMaisonGiven', { num: activeHomeworkNum });
                onRemarkChange(replaceOrInsertHomeworkInRemark(remark, dmText));
              }
            }}
            className="remark-chip"
            title={t('remark.devoirMaisonGivenSimple')}
          >
            <FileText className="remark-chip-icon" />
            <span>{t('remark.devoirMaisonGivenSimple')}</span>
          </motion.button>

          {/* Les activités pédagogiques filtrées selon le cycle (isKindOffered) : une activité déjà présente reste visible */}
          {PEDAGOGICAL_ACTIVITIES.filter(act => isKindOffered(act.type, { cycle, level: classLevel }) || remarkHasActivity(remark, act)).map(act => {
            const fullText = t(act.labelKey);
            const chipLabel = activityShortLabel(act, locale as AppLocale);
            const active = remarkHasActivity(remark, act);
            const Icon = ACTIVITY_ICONS[act.type];

            return (
              <motion.button
                key={act.type}
                type="button"
                data-selected={active}
                whileTap={{ scale: 0.96 }}
                transition={{ type: 'spring', stiffness: 500, damping: 28 }}
                onClick={() => {
                  triggerHaptic();
                  if (active) {
                    onRemarkChange(removeActivityLines(remark, act));
                  } else {
                    onRemarkChange(addActivityLine(remark, fullText));
                  }
                }}
                className="remark-chip"
                title={fullText}
              >
                <Icon className="remark-chip-icon" />
                <span>{chipLabel}</span>
              </motion.button>
            );
          })}
        </div>
      </div>

      {/* Zone de saisie enrichie avec menu contextuel de sélection identique à la création de contenu */}
      <div className="space-y-2">
        <div className="remark-textarea-wrapper">
          <ContextualDescriptionEditor
            id="assign-date-remark"
            externalRef={textareaRef}
            value={remark}
            onChange={onRemarkChange}
            dir={fieldDir}
            rows={4}
            placeholder={placeholder}
            className="!min-h-[125px]"
          />
        </div>
        <div className="flex justify-end pe-1">
          <span className="text-xs text-muted-foreground/75 font-sans font-medium">
            {charCount} {locale === 'ar' ? 'حرف' : locale === 'en' ? 'characters' : 'caractères'}
          </span>
        </div>
        {remark.trim() && (
          <div className="rounded-2xl border border-border/70 bg-muted/25 p-3 text-sm text-foreground shadow-2xs">
            <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-muted-foreground/80">
              {t('editContent.preview')}
            </p>
            <MathText source={remark} cacheKey={`remark-preview-${remark}`}>
              <div dir="auto" className="editor-type-remark space-y-1 text-start text-xs sm:text-sm leading-relaxed">
                {renderDescriptionWithBold(remark)}
              </div>
            </MathText>
          </div>
        )}
      </div>
    </div>
  );
};
