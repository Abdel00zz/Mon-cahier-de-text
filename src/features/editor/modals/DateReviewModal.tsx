import React, { useEffect } from 'react';
import { Modal } from '@/components/ui/modal';
import { Button } from '@/components/ui/button';
import { useLocale } from '@/i18n/LocaleProvider';
import { guardUnsavedInput } from '@/platform/unsavedInput';
import { TriangleAlert } from 'lucide-react';

interface DateReviewModalProps {
  isOpen: boolean;
  date: string;
  warnings: { message: string; blocking?: boolean }[];
  /** Revient exactement au formulaire qui a proposé la date, sans perdre la saisie. */
  onModify: () => void;
  onConfirm: () => void;
}

/** Étape unique avant toute écriture d'une date qui mérite une vérification. */
export const DateReviewModal: React.FC<DateReviewModalProps> = ({ isOpen, date, warnings, onModify, onConfirm }) => {
  const { t, locale } = useLocale();
  // La saisie attend derrière cette étape : « retour » y revient au lieu de quitter le cahier.
  useEffect(() => isOpen ? guardUnsavedInput(onModify) : undefined, [isOpen, onModify]);
  const selectedDate = new Date(`${date}T12:00:00Z`);
  const validDate = Number.isFinite(selectedDate.getTime());
  const blocked = warnings.some(warning => warning.blocking);
  const distinctWarnings = warnings.filter(
    (warning, index, all) => all.findIndex(item => item.message === warning.message) === index,
  );

  return (
    <Modal
      isOpen={isOpen}
      onClose={onModify}
      title={
        <div className="flex items-center gap-3">
          <span className="date-review-icon flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-amber-600 dark:text-amber-300">
            <TriangleAlert className="h-5 w-5 stroke-[1.8]" aria-hidden />
          </span>
          <span className="date-review-title max-w-[15rem] text-base sm:text-xl font-bold leading-tight tracking-tight text-foreground">
            {t('dateReview.title')}
          </span>
        </div>
      }
      description={validDate ? t('dateReview.selectedDate', {
        date: new Intl.DateTimeFormat(locale === 'ar' ? 'ar-MA' : locale === 'en' ? 'en-GB' : 'fr-MA', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Africa/Casablanca' }).format(selectedDate),
      }) : undefined}
      maxWidth="md"
      className="sm:max-w-lg"
      footer={
        <div className="modal-actions">
          <Button type="button" variant="tinted" size="modal" onClick={onModify}>
            {t('dateReview.modify')}
          </Button>
          <Button type="button" size="modal" onClick={onConfirm} disabled={!validDate || blocked} className="modal-actions__primary" aria-label={t('dateReview.confirmAria')}>
            {t('dateReview.confirmAria')}
          </Button>
        </div>
      }
    >
      <div className="date-review-alert rounded-2xl border p-4 sm:p-5">
        <div role="status" aria-live="polite">
          <p className="text-xs sm:text-sm font-bold text-amber-900 dark:text-amber-200">{t('dateReview.check')}</p>
          <ul className="mt-2.5 divide-y divide-amber-500/15">
            {distinctWarnings.map((warning, index) => (
              <li key={index} className="flex items-start gap-2.5 py-2.5 first:pt-0 last:pb-0">
                <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-amber-500" aria-hidden />
                <span className="text-xs font-semibold leading-relaxed text-foreground">{warning.message}</span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-[11px] font-medium leading-relaxed text-muted-foreground">
            {t('dateReview.hint')}
          </p>
        </div>
      </div>
    </Modal>
  );
};
