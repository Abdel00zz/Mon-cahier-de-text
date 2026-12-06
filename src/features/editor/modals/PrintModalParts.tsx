import React from 'react';
import { formatDateDDMMYYYY } from '@/domain/notebook/dataUtils';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { useLocale } from '@/i18n/LocaleProvider';

/**
 * Briques de la modale d'impression. Une seule grammaire visuelle : un
 * intitulé de groupe discret, puis une liste à filets où chaque réglage tient
 * sur une rangée (libellé à gauche, contrôle à droite).
 */

export const PrintGroup: React.FC<{ label: string; children: React.ReactNode; className?: string }> = ({ label, children, className }) => (
  <section className={`print-group ${className ?? ''}`}>
    <h3 className="print-group-label">{label}</h3>
    {children}
  </section>
);

export const PrintSettingRow: React.FC<{
  label: string;
  hint?: string;
  control: React.ReactNode;
  as?: 'div' | 'label';
}> = ({ label, hint, control, as = 'div' }) => {
  const Tag = as;
  return (
    <Tag className="print-setting-row">
      <span className="print-setting-text">
        <span className="print-setting-label">{label}</span>
        {hint && <span className="print-setting-hint">{hint}</span>}
      </span>
      <span className="print-setting-control">{control}</span>
    </Tag>
  );
};

/** Pastille d'état d'une séance : point de couleur + mot, lisible sans la couleur. */
const SessionStatus: React.FC<{ isNew: boolean }> = ({ isNew }) => {
  const { t } = useLocale();
  return (
    <span className="print-session-status" data-state={isNew ? 'new' : 'printed'}>
      <span aria-hidden="true" className="print-session-dot" />
      {isNew ? t('print.newSingle') : t('print.alreadyPrinted')}
    </span>
  );
};

export const PrintSessionPicker: React.FC<{
  allDates: string[];
  newDates: string[];
  selected: Set<string>;
  printedSet: Set<string>;
  historyKnown: boolean;
  format: (count: number) => string;
  onChange: (next: Set<string>) => void;
}> = ({ allDates, newDates, selected, printedSet, historyKnown, format, onChange }) => {
  const { t } = useLocale();
  const toggle = (date: string) => {
    const next = new Set(selected);
    if (next.has(date)) next.delete(date);
    else next.add(date);
    onChange(next);
  };
  const quick: Array<{ key: string; label: string; dates: string[]; disabled?: boolean }> = [
    { key: 'all', label: t('print.all'), dates: allDates },
    { key: 'new', label: t('print.newOnlyShort'), dates: newDates, disabled: newDates.length === 0 },
    { key: 'none', label: t('print.none'), dates: [] },
  ];
  return (
    <div className="print-picker">
      <div className="print-picker-head">
        <span className="print-picker-count">
          {t('print.sessionsToPrint', { selected: format(selected.size), total: format(allDates.length) })}
        </span>
        <span className="print-quick-actions">
          {quick.map(action => (
            <Button key={action.key} type="button" variant="ghost" size="sm" disabled={action.disabled} onClick={() => onChange(new Set(action.dates))} className="print-quick-btn h-auto min-h-8 px-2 py-1 text-xs">
              {action.label}
            </Button>
          ))}
        </span>
      </div>
      <div className="print-picker-list">
        {allDates.map(date => {
          const checked = selected.has(date);
          return (
            <label key={date} className="print-session-chip" data-checked={checked || undefined}>
              <Checkbox checked={checked} onCheckedChange={() => toggle(date)} />
              <span className="print-session-date"><bdi dir="ltr">{formatDateDDMMYYYY(date)}</bdi></span>
              {historyKnown && <SessionStatus isNew={!printedSet.has(date)} />}
            </label>
          );
        })}
      </div>
    </div>
  );
};

/** Dates concernées par le mode « nouveautés » : une rangée de jetons, sans cadre. */
export const NewDatesPreview: React.FC<{ dates: string[]; format: (count: number) => string }> = ({ dates, format }) => {
  const { t } = useLocale();
  return (
    <div className="print-date-tokens">
      {dates.slice(0, 12).map(date => (
        <span key={date} className="print-date-token"><bdi dir="ltr">{formatDateDDMMYYYY(date)}</bdi></span>
      ))}
      {dates.length > 12 && (
        <span className="print-date-token print-date-token--more">{t('print.otherCount', { count: format(dates.length - 12) })}</span>
      )}
    </div>
  );
};

/** Sortie du papier pendant la mise en page : discrète, sans couleurs codées en dur. */
export const PrintProgress: React.FC<{ label: string }> = ({ label }) => {
  const { t, locale } = useLocale();
  return (
    <div className="receipt-slot-container" role="status">
      <div className="receipt-slot">
        <div className="receipt-printer-head" />
        <div className="receipt-paper">
          <div className="receipt-meta">
            <span>{t('print.title')}</span>
            <span>{new Date().toLocaleDateString(locale === 'ar' ? 'ar-MA' : locale === 'en' ? 'en-GB' : 'fr-FR')}</span>
          </div>
          <div className="receipt-rule" />
          <div className="receipt-main">{label}</div>
          <div className="receipt-rule" />
          <div className="receipt-lines" aria-hidden="true"><span /><span /><span /></div>
        </div>
      </div>
    </div>
  );
};
