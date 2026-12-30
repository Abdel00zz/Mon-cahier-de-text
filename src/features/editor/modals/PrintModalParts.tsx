import React from 'react';
import { formatDateDDMMYYYY } from '@/domain/notebook/dataUtils';
import { Checkbox } from '@/components/ui/checkbox';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Badge } from '@/components/ui/badge';
import { useLocale } from '@/i18n/LocaleProvider';
import { textDirectionAttribute } from '@/lib/text/textDirection';
import type { PrintMode, PrintModalProps } from './printModalTypes';

/**
 * Briques de la modale d'impression. Une seule grammaire : des rangées
 * séparées par des filets fins, libellé à gauche et contrôle à droite.
 */

export interface PrintChoice {
  value: PrintMode;
  title: string;
  detail: string;
  recommended?: boolean;
  disabled?: boolean;
}

/** Le contenu à imprimer : trois choix exclusifs, avec leur volume. */
export const PrintChoiceList: React.FC<{
  choices: PrintChoice[];
  value: PrintMode;
  onChange: (mode: PrintMode) => void;
  children?: (mode: PrintMode) => React.ReactNode;
}> = ({ choices, value, onChange, children }) => {
  const { t, isRtl } = useLocale();
  return (
    <RadioGroup value={value} onValueChange={next => onChange(next as PrintMode)} dir={isRtl ? 'rtl' : 'ltr'} aria-label={t('print.typeAria')} className="print-choices">
      {choices.map(choice => (
        <div key={choice.value} className="print-choice" data-selected={value === choice.value || undefined} data-disabled={choice.disabled || undefined}>
          <label className="print-choice-row">
            <RadioGroupItem value={choice.value} disabled={choice.disabled} className="print-choice-radio" />
            <span className="print-choice-text">
              <span className="print-choice-title">
                {choice.title}
                {choice.recommended && <Badge variant="secondary" className="print-recommended">{t('print.recommended')}</Badge>}
              </span>
              <span className="print-choice-detail">{choice.detail}</span>
            </span>
          </label>
          {value === choice.value && children?.(choice.value)}
        </div>
      ))}
    </RadioGroup>
  );
};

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

/** Séances cochées une à une ; les raccourcis sont de simples liens. */
export const PrintSessionPicker: React.FC<{
  allDates: string[];
  newDates: string[];
  summaries?: PrintModalProps['summaries'];
  selected: Set<string>;
  printedSet: Set<string>;
  historyKnown: boolean;
  format: (count: number) => string;
  onChange: (next: Set<string>) => void;
}> = ({ allDates, newDates, summaries, selected, printedSet, historyKnown, format, onChange }) => {
  const { t } = useLocale();
  const toggle = (date: string) => {
    const next = new Set(selected);
    if (next.has(date)) next.delete(date);
    else next.add(date);
    onChange(next);
  };
  const quick: Array<{ key: string; label: string; dates: string[]; disabled?: boolean }> = [
    { key: 'all', label: t('print.all'), dates: allDates },
    ...(historyKnown ? [{ key: 'new', label: t('print.newOnlyShort'), dates: newDates, disabled: newDates.length === 0 }] : []),
    { key: 'none', label: t('print.none'), dates: [] },
  ];
  return (
    <div className="print-picker">
      <div className="print-picker-head">
        <span className="print-picker-count">{t('print.sessionsToPrint', { selected: format(selected.size), total: format(allDates.length) })}</span>
        <span className="print-quick-actions">
          {quick.map(action => (
            <button key={action.key} type="button" disabled={action.disabled} onClick={() => onChange(new Set(action.dates))} className="print-quick-btn">{action.label}</button>
          ))}
        </span>
      </div>
      <div className="print-picker-list">
        {allDates.map(date => {
          const summary = summaries?.[date];
          return (
            <label key={date} className="print-session" data-checked={selected.has(date) || undefined}>
              <Checkbox checked={selected.has(date)} onCheckedChange={() => toggle(date)} />
              <bdi dir="ltr" className="print-session-date">{formatDateDDMMYYYY(date)}</bdi>
              {summary && summary.titles.length > 0 && (
                <span className="print-pick-content">
                  <span className="print-pick-titles" dir={textDirectionAttribute(summary.titles[0])}>{summary.titles.join(' · ')}</span>
                  {summary.more > 0 && <bdi dir="ltr" className="print-pick-more">+{format(summary.more)}</bdi>}
                </span>
              )}
              {historyKnown && !printedSet.has(date) && <span className="print-session-new">{t('print.newSingle')}</span>}
            </label>
          );
        })}
      </div>
    </div>
  );
};

/** Dates concernées par « nouveautés » : une ligne de texte, sans cadres. */
export const NewDatesLine: React.FC<{ dates: string[]; format: (count: number) => string }> = ({ dates, format }) => {
  const { t } = useLocale();
  const shown = dates.slice(0, 6).map(date => formatDateDDMMYYYY(date));
  return (
    <p className="print-new-dates">
      <bdi dir="ltr">{shown.join(' · ')}</bdi>
      {dates.length > shown.length && <> {t('print.otherCount', { count: format(dates.length - shown.length) })}</>}
    </p>
  );
};
