import { uniq } from 'es-toolkit';
import type { DateMergeMeta } from '@/domain/notebook/tableRows';
import { FC, memo } from 'react';
import { useLocale, type AppLocale } from '@/i18n/LocaleProvider';
import { dateTimeFormat } from '@/lib/formatters';
import { parseDateInput } from '@/domain/notebook/dataUtils';
import { hasHomeworkMention, splitRemarkContent } from '@/domain/evaluations/homeworkNumbering';
import { normalizeActivityText } from '@/domain/evaluations/pedagogicalActivities';
import type { NotebookDocumentPreview } from '@/domain/evaluations/assessmentSync';
import { RemarkEntries } from './RemarkEntries';
import { SessionDocuments } from './SessionDocuments';

const longDate = { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', calendar: 'gregory' } as const;
const longDayMonth = { day: 'numeric', month: 'long', calendar: 'gregory' } as const;

/**
 * Date du tableau : chiffres seuls, « jj-mm » à l'écran (« jj-mm-aaaa » sur
 * papier), sans nom de jour ni de mois. La forme longue (« jeudi 10 décembre 2026 ») reste dans l'info-bulle
 * et pour les lecteurs d'écran. Certains cahiers importés ne gardent que le
 * jour et le mois : la date s'écrit alors « jj-mm ».
 */
function calendarDate(source: string, locale: AppLocale) {
  const partial = /^(\d{1,2})[/.-](\d{1,2})$/.exec(source);
  const date = parseDateInput(partial ? `${source.replace(/[.-]/g, '/')}/2000` : source);
  if (!date || !Number.isFinite(date.getTime())) return null;
  const dayMonth = [date.getDate(), date.getMonth() + 1].map(n => String(n).padStart(2, '0')).join('-');
  const year = partial ? undefined : String(date.getFullYear());
  const label = dateTimeFormat(locale, partial ? longDayMonth : longDate).format(date);
  return { dayMonth, year, label, source };
}

const parseRangeOrPair = (str: string) => {
  if (!str) return null;
  const trimmed = str.trim();

  // 1. Détection de plage : "Du ... au ...", "من ... إلى ...", "From ... to ..."
  const rangeMatch = trimmed.match(
    /(?:Du|du|De|de|From|from|من)\s+(\d{4}-\d{2}-\d{2}|\d{1,2}[/.-]\d{1,2}(?:[/.-]\d{2,4})?)\s+(?:au|à|a|to|إلى)\s+(\d{4}-\d{2}-\d{2}|\d{1,2}[/.-]\d{1,2}(?:[/.-]\d{2,4})?)/i
  );
  if (rangeMatch) return { range: true, tokens: rangeMatch.slice(1) };

  // 2. Détection de deux jours avec 'et' / 'و' / 'and'
  const pairMatch = trimmed.match(
    /(?:^|\s)(\d{4}-\d{2}-\d{2}|\d{1,2}[/.-]\d{1,2}(?:[/.-]\d{2,4})?)\s+(?:et|and|و)\s+(\d{4}-\d{2}-\d{2}|\d{1,2}[/.-]\d{1,2}(?:[/.-]\d{2,4})?)(?:\s|$)/i
  );
  return pairMatch ? { range: false, tokens: pairMatch.slice(1) } : null;
};

/** Les dates simples et fusionnées partagent exactement la même typographie. */
export const DateCard: FC<{ dateStr?: string; hasWarning?: boolean }> = memo(({ dateStr, hasWarning }) => (
  dateStr ? <MultiDateCard dates={[dateStr]} hasWarning={hasWarning} /> : null
));

DateCard.displayName = 'DateCard';

export const MultiDateCard: FC<{ dates: string[]; hasWarning?: boolean }> = memo(({ dates, hasWarning }) => {
  const { locale, t } = useLocale();
  const compound = dates.length === 1 ? parseRangeOrPair(dates[0]) : null;
  const allTokens = compound?.tokens ?? dates.flatMap(d => {
    if (!d) return [];
    const iso = d.match(/\b\d{4}-\d{2}-\d{2}\b/g);
    if (iso && iso.length > 0) return iso;
    const ddmmyyyy = d.match(/\b\d{1,2}[/.-]\d{1,2}(?:[/.-]\d{2,4})?\b/g);
    if (ddmmyyyy && ddmmyyyy.length > 0) return ddmmyyyy;
    return [d.trim()];
  });

  const parsedDates = uniq(allTokens).map(token => calendarDate(token, locale)).filter(date => date !== null);
  if (!parsedDates.length) return null;
  const separator = compound?.range ? t('evaluations.rangeSeparator') : locale === 'ar' ? 'و' : locale === 'en' ? 'and' : 'et';
  return (
    <div dir={locale === 'ar' ? 'rtl' : 'ltr'} className={`editor-date-value ${hasWarning ? 'text-alert-strong' : ''}`}>
      {parsedDates.map((date, i) => (
        <div key={date.source} className="editor-date-entry">
          {i > 0 && <span className="editor-date-join">{separator}</span>}
          {/* Étiquette « jj-mm » à l'écran ; l'année, toujours dans l'info-bulle,
              n'apparaît qu'à l'impression (tableCells.css). */}
          <bdi dir="ltr" data-date-token className="editor-date-stamp" title={date.label}>
            <span className="editor-date-daymonth">{date.dayMonth}</span>
            {date.year && <span className="editor-date-year">-{date.year}</span>}
          </bdi>
        </div>
      ))}
    </div>
  );
});

MultiDateCard.displayName = 'MultiDateCard';

/** Libellé d'une cellule datée : la date en toutes lettres, puis le geste. */
export function dateCellLabel(dates: readonly unknown[], locale: AppLocale, action: string): string {
  const labels = dates.flatMap(date => (typeof date === 'string' && date.trim() ? [calendarDate(date.trim(), locale)?.label ?? date.trim()] : []));
  return [...labels, action].join(' · ');
}

export const DateCell: FC<{ dateStr?: string; merge?: DateMergeMeta; hasWarning?: boolean }> = memo(({ dateStr, merge, hasWarning }) => {
  if (merge?.isMerged && merge.indexInGroup !== 0) return null;
  return <DateCard dateStr={dateStr} hasWarning={hasWarning} />;
});

DateCell.displayName = 'DateCell';

export const RemarkCell: FC<{
  value?: string;
  merge?: DateMergeMeta;
  onOpenRemark?: () => void;
  sessionAnnotation?: string;
  sessionDocuments?: readonly NotebookDocumentPreview[];
  onOpenDocumentPreview?: (preview: NotebookDocumentPreview) => void;
}> = memo(({ value, merge, onOpenRemark, sessionAnnotation, sessionDocuments, onOpenDocumentPreview }) => {
  const { t } = useLocale();
  const shouldMerge = !!merge?.isMerged;

  // La remarque d'une séance fusionnée s'écrit PARTOUT : une seule cible, donc
  // une seule saisie et une seule annulation pour tout le groupe.
  const editable = typeof onOpenRemark === 'function';
  const cellTitle = editable ? t('remark.editTitle') : undefined;
  return (
    <div data-editor-cell="remark">
    <button
      type="button"
      onClick={(e) => { e.stopPropagation(); onOpenRemark?.(); }}
      disabled={!editable}
      title={cellTitle}
      aria-label={cellTitle}
      data-remark-cell="true"
      data-add-label={editable && !shouldMerge && !value && !sessionAnnotation ? t('editor.addNote') : undefined}
    >
      {(() => {
        const showMainRemark = !shouldMerge || merge!.indexInGroup === Math.floor(merge!.count / 2);
        const fullRemark = merge?.sharedRemark ?? value;
        const { homeworkLine, otherRemark } = splitRemarkContent(fullRemark);
        const existingNormalized = new Set(
          (fullRemark ?? '').split('\n').map(normalizeActivityText).filter(Boolean),
        );
        const visibleAnnotations = sessionAnnotation
          ? sessionAnnotation
              .split('\n')
              .map(line => line.trim())
              .filter(line => {
                if (!line) return false;
                if (homeworkLine && hasHomeworkMention(line)) return false;
                return !existingNormalized.has(normalizeActivityText(line));
              })
          : [];
        return (
          <RemarkEntries
            homeworkLine={homeworkLine}
            otherRemark={otherRemark}
            annotations={visibleAnnotations}
            showMain={showMainRemark}
          />
        );
      })()}
    </button>
    <SessionDocuments documents={sessionDocuments} onOpen={onOpenDocumentPreview}/>
    </div>
  );
});
RemarkCell.displayName = 'RemarkCell';
