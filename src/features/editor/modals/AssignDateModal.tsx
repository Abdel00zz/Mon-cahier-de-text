import { sessionDateKeys } from '@/domain/evaluations/homeworkPlacement';
import {
  extractHomeworkAssignmentNumber,
  hasHomeworkAssignmentMention,
  getChronologicalHomeworkNumber,
} from '@/domain/evaluations/homeworkNumbering';
import { type HomeworkMoment } from '@/domain/evaluations/homeworkCycle';
import { findItem } from '@/domain/notebook/dataUtils';
import { FC, useEffect, useMemo, useRef, useState } from 'react';
import { Modal } from '@/components/ui/modal';
import { motion } from 'framer-motion';
import { hapticFeedback } from '@/hooks/useHapticFeedback';
import { CalendarDays, CalendarX, X, Plus, AlertTriangle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Segmented } from '@/components/ui/segmented';
import type { SessionPatch } from '@/domain/notebook/sessionEditing';
import type { SessionEditorState } from '../hooks/useSessionAssignment';
import type { TimetableEntry, TimetableClockPolicy, LessonsData, Cycle } from '@/types';
import type { NotebookDocumentPreview } from '@/domain/evaluations/assessmentSync';
import type { SessionRemarkEntry } from '@/domain/evaluations/sessionActivityRemarks';
import {
  mergeAnnotationIntoRemark,
  stripVirtualRemarkCopies,
  syncRemovedActivityRemarks,
} from '@/domain/evaluations/sessionRemarkChanges';
import { PEDAGOGICAL_ACTIVITIES, remarkHasActivity } from '@/domain/evaluations/pedagogicalActivities';
import { todayInMorocco } from '@/domain/calendar/calendar';
import { addDaysIso } from '@/domain/notebook/dataUtils';
import { extractDateRange, formatPedagogicalDateCell } from '@/domain/evaluations/notebookSyncBridge';
import { resolveClassSessionDatesInRange } from '@/domain/notebook/classSessionDates';
import { useLocale } from '@/i18n/LocaleProvider';
import { cn } from '@/lib/utils';
import { MovedRowNotice, ResumedInputNotice } from '@/components/ui/input-notices';
import { useModalDismiss } from '@/components/ui/modal-bottom-sheet';
import { indicesKey } from '@/domain/notebook/lessonRows';
import { formDraftKey } from '@/infrastructure/storage/formDrafts';
import { useFormDraft } from '@/hooks/useFormDraft';
import { RemarqueSimplifiee } from './SessionRemarkField';
import './AssignDateModal.premium.css';
import './paperFormModal.css';

interface AssignDateModalProps {
  isOpen: boolean;
  onClose: () => void;
  onApply: (patch: SessionPatch) => void;
  session: SessionEditorState;
  /** validation intelligente : alertes live pour la date choisie (emploi du temps, fériés, vacances, absences) */
  getDateWarnings?: (date: string) => { type: string; message: string }[];
  classId?: string;
  cycle?: Cycle;
  classLevel?: string;
  timetable?: TimetableEntry[];
  timetableClock?: TimetableClockPolicy;
  lessonsData?: LessonsData | unknown;
  /** Annotations de la séance (ex: Devoir maison 1 donné, Contrôle des cahiers...) */
  sessionAnnotation?: string;
  getSessionAnnotation?: (date?: string) => string | undefined;
  getSessionRemarkEntries?: (date?: string) => readonly SessionRemarkEntry[];
  /** Cycle des devoirs maison de la classe : donnés puis corrigés (deux séances). */
  homeworkMoments?: readonly HomeworkMoment[];
  /** Sujets et documents associés à cette séance pour aperçu */
  sessionDocuments?: readonly NotebookDocumentPreview[];
  getSessionDocuments?: (date: string) => readonly NotebookDocumentPreview[] | undefined;
  onOpenDocumentPreview?: (preview: NotebookDocumentPreview) => void;
}

const isoFromOffset = (offset: number) => addDaysIso(todayInMorocco(), offset);

/** La croix de l'en-tête passe par la même garde que le clic dehors. */
function CloseButton() {
  const { t } = useLocale();
  const dismiss = useModalDismiss();
  return (
    <button type="button" onClick={() => dismiss()} className="remark-close-btn" title={t('common.close')} aria-label={t('common.close')}>
      <X className="size-3.5" strokeWidth={2.25} aria-hidden="true" />
    </button>
  );
}

/** Les champs tels qu'ils étaient à l'ouverture, pour savoir si quelque chose a été saisi. */
interface SessionForm {
  actionType: 'associate' | 'dissociate'; selectedDate: string; endDate: string; isRangeOpen: boolean;
  remark: string; dateChanged: boolean; remarkChanged: boolean;
}

export const AssignDateModal: FC<AssignDateModalProps> = ({
  isOpen,
  onClose,
  onApply,
  session,
  getDateWarnings,
  classId,
  cycle,
  classLevel,
  timetable,
  timetableClock,
  lessonsData,
  sessionAnnotation,
  getSessionAnnotation,
  getSessionRemarkEntries,
  homeworkMoments,
  sessionDocuments,
  getSessionDocuments,
  onOpenDocumentPreview,
}) => {
  const { t, locale, isRtl } = useLocale();
  const localeCode = locale === 'ar' ? 'ar-MA' : locale === 'en' ? 'en-GB' : 'fr-MA';
  const number = useMemo(() => new Intl.NumberFormat(localeCode), [localeCode]);
  const [actionType, setActionType] = useState<'associate' | 'dissociate'>('associate');
  const [selectedDate, setSelectedDate] = useState(() => isoFromOffset(0));
  const [endDate, setEndDate] = useState('');
  const [isRangeOpen, setIsRangeOpen] = useState(false);
  const [remark, setRemark] = useState('');
  const [dateChanged, setDateChanged] = useState(false);
  const [remarkChanged, setRemarkChanged] = useState(false);
  const [activityRemarks, setActivityRemarks] = useState<Record<string, string | null>>({});
  const [isSuccessSaved, setIsSuccessSaved] = useState(false);
  /*
   * Sens de saisie de la remarque : elle suit SON écriture, jamais celle du
   * cahier — un texte arabe commence à droite même dans un cahier latin, et un
   * texte latin commence à gauche dans une interface arabe. Un champ vide garde
   * le sens de l'interface, pour que le repère d'aide soit bien orienté (même
   * règle que les champs de contenu, voir ContentFields).
   */
  const fieldDir = remark ? 'auto' : isRtl ? 'rtl' : 'ltr';
  const { selection, intent, patch, lost } = session;
  const savedMark = isSuccessSaved && !lost;
  const selectedCount = selection.targets.length;
  const activityEntries = useMemo(() => [...new Map(selection.targets.flatMap(indices =>
    sessionDateKeys(findItem(session.source, indices).item?.date).flatMap(date => getSessionRemarkEntries?.(date) ?? []),
  ).map(entry => [entry.id, entry])).values()], [selection, session.source, getSessionRemarkEntries]);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (isOpen && intent === 'remark') {
      const timer = setTimeout(() => {
        if (textareaRef.current) {
          textareaRef.current.focus();
          const len = textareaRef.current.value.length;
          textareaRef.current.setSelectionRange(len, len);
        }
      }, 50);
      return () => clearTimeout(timer);
    }
  }, [isOpen, intent]);

  const form = useMemo<SessionForm>(() => ({ actionType, selectedDate, endDate, isRangeOpen, remark, dateChanged, remarkChanged }),
    [actionType, selectedDate, endDate, isRangeOpen, remark, dateChanged, remarkChanged]);
  const [opening, setOpening] = useState<SessionForm | null>(null);
  const isDirty = opening !== null && (patch !== undefined
    || (['actionType', 'selectedDate', 'endDate', 'isRangeOpen', 'remark'] as const).some(field => form[field] !== opening[field]));
  const draft = useFormDraft({ open: isOpen, dirty: isDirty, value: form });
  const fill = (next: SessionForm) => {
    setActionType(next.actionType);
    setSelectedDate(next.selectedDate);
    setEndDate(next.endDate);
    setIsRangeOpen(next.isRangeOpen);
    setRemark(next.remark);
    setDateChanged(next.dateChanged);
    setRemarkChanged(next.remarkChanged);
  };

  // Une initialisation par ouverture : un réglage ou une annotation reçus d'un autre appareil
  // pendant la frappe ne remettent jamais les champs à zéro.
  const seeded = useRef(false);
  useEffect(() => {
    if (!isOpen) { seeded.current = false; return; }
    if (seeded.current) return;
    seeded.current = true;
    setIsSuccessSaved(false);
    const { startDate, endDate: extractedEnd } = extractDateRange(patch?.date ?? selection.date);
    const rawRemark = (patch?.remark ?? selection.remark ?? '').trim();
    const annotation = intent === 'remark' && startDate ? (getSessionAnnotation?.(startDate)
      ?? sessionAnnotation
      ?? activityEntries.filter(entry => !entry.hidden).map(entry => entry.text).join('\n')).trim() : null;
    const start: SessionForm = {
      actionType: patch?.date === '' ? 'dissociate' : 'associate',
      selectedDate: startDate || (selection.mixedDates ? '' : isoFromOffset(0)),
      endDate: extractedEnd || '',
      isRangeOpen: Boolean(extractedEnd),
      remark: annotation === null ? rawRemark : mergeAnnotationIntoRemark(rawRemark, annotation),
      dateChanged: patch?.date !== undefined,
      remarkChanged: patch?.remark !== undefined,
    };
    setOpening(start);
    setActivityRemarks(patch?.activityRemarks ?? {});
    const place = session.absenceDate ?? selection.targets.map(indicesKey).join(',');
    const saved = draft.take(formDraftKey('session', `${classId ?? ''}:${intent}:${place}`, { date: selection.date, remark: selection.remark }));
    fill(patch || !saved ? start : saved);
  });

  const activeDate = selectedDate || (selection.date ? extractDateRange(selection.date).startDate : '');
  const resolvedDocs = sessionDocuments ?? (activeDate ? getSessionDocuments?.(activeDate) : undefined);

  // Détection et synchronisation avancée du numéro de devoir maison (إعطاء الفرض المنزلي).
  // Attribution et correction sont DEUX lignes distinctes du même devoir :
  // chaque détection ignore l'autre temps pour que les pastilles ne se confondent pas.
  const detectedHomeworkNum = useMemo(() => extractHomeworkAssignmentNumber(remark), [remark]);
  const hasHomework = useMemo(() => Boolean(detectedHomeworkNum !== null || hasHomeworkAssignmentMention(remark)), [detectedHomeworkNum, remark]);
  const hasPedagogicalActivity = useMemo(
    () => PEDAGOGICAL_ACTIVITIES.some(activity => remarkHasActivity(remark, activity)),
    [remark],
  );
  const chronologicalNumForDate = useMemo(() => {
    /*
     * Les devoirs déjà donnés vivent dans la FEUILLE d'évaluations
     * (`manualAssessments` + `assessmentDates`) : la mention de séance est un
     * badge, plus une ligne de texte dans la remarque. Sans ces sources, le
     * calcul ne voyait aucun jalon et chaque nouveau devoir valait « 1 ».
     */
    const moments = homeworkMoments ?? [];
    return getChronologicalHomeworkNumber({
      lessons: lessonsData as LessonsData,
      targetDate: selectedDate,
      manualAssessments: moments.map(moment => ({
        id: moment.id, type: 'maison', num: moment.num, dateISO: moment.givenDateISO,
      })),
      assessmentDates: Object.fromEntries(moments.map(moment => [moment.id, moment.givenDateISO ?? ''])),
    });
  }, [homeworkMoments, lessonsData, selectedDate]);
  const activeHomeworkNum = useMemo(() => {
    if (detectedHomeworkNum !== null && detectedHomeworkNum > 0) return detectedHomeworkNum;
    return chronologicalNumForDate;
  }, [detectedHomeworkNum, chronologicalNumForDate]);

  const appliesDate = dateChanged || ((intent === 'date' || (!selection.date && (hasHomework || hasPedagogicalActivity))) && !selection.mixedDates);
  const chooseDate = (newDate: string) => {
    const prevDate = selectedDate;
    setSelectedDate(newDate);
    setDateChanged(true);

    if (intent !== 'remark') return;

    // En édition de remarque : réactualiser l'annotation de séance affichée dans le champ
    const prevAnnotation = ((prevDate ? getSessionAnnotation?.(prevDate) : undefined) ?? sessionAnnotation ?? '').trim();
    const nextAnnotation = ((newDate ? getSessionAnnotation?.(newDate) : undefined) ?? '').trim();

    if (prevAnnotation !== nextAnnotation) {
      setRemark(current => {
        const trimmed = current.trim();
        if (!trimmed || trimmed === prevAnnotation) {
          return nextAnnotation;
        }
        if (prevAnnotation && trimmed.includes(prevAnnotation)) {
          return nextAnnotation
            ? trimmed.replace(prevAnnotation, nextAnnotation)
            : trimmed.replace(prevAnnotation, '').trim();
        }
        if (nextAnnotation && !trimmed.includes(nextAnnotation)) {
          return `${nextAnnotation}\n${trimmed}`;
        }
        return current;
      });
      setRemarkChanged(true);
    }
  };
  const invalidDate = appliesDate && actionType === 'associate' && !selectedDate;

  // Alertes live : recalculées à chaque changement de date choisie.
  const dateWarnings = useMemo(
    () => (appliesDate && actionType === 'associate' && getDateWarnings && selectedDate ? getDateWarnings(selectedDate) : []),
    [appliesDate, actionType, getDateWarnings, selectedDate]
  );

  const handleApply = () => {
    if (invalidDate) return;
    const effectiveLocale = locale === 'ar' ? 'ar' : locale === 'en' ? 'en' : 'fr';
    let finalDate = selectedDate;
    if (isRangeOpen && endDate && endDate > selectedDate) {
      const intersecting = resolveClassSessionDatesInRange(selectedDate, endDate, classId, timetable, timetableClock, lessonsData ?? session.source);
      finalDate = formatPedagogicalDateCell(selectedDate, endDate, effectiveLocale, intersecting);
    }

    const targetDate = actionType === 'associate' ? selectedDate : '';
    const relevantEntries = (targetDate ? getSessionRemarkEntries?.(targetDate) : undefined) ?? activityEntries;
    const syncedActivityRemarks = intent === 'remark' ? syncRemovedActivityRemarks(remark, relevantEntries, activityRemarks) : { ...activityRemarks };
    const cleanRemark = intent === 'remark' ? stripVirtualRemarkCopies(remark, relevantEntries) : remark;

    onApply({
      ...(appliesDate ? { date: actionType === 'associate' ? finalDate : '' } : {}),
      ...(intent === 'remark' || remarkChanged ? { remark: cleanRemark } : {}),
      ...(Object.keys(syncedActivityRemarks).length ? { activityRemarks: syncedActivityRemarks } : {}),
      ...(intent === 'remark' && hasHomework && actionType === 'associate' && selectedDate ? { homeworkGiven: activeHomeworkNum } : {}),
    });
  };

  const handleApplyWithFeedback = () => {
    if (isSuccessSaved) return;
    setIsSuccessSaved(true);
    hapticFeedback.impact('light');
    window.setTimeout(() => {
      handleApply();
    }, 280);
  };

  const renderRemarque = () => (
    <RemarqueSimplifiee
      remark={remark}
      onRemarkChange={newVal => {
        setRemark(newVal);
        setRemarkChanged(true);
      }}
      textareaRef={textareaRef}
      fieldDir={fieldDir}
      placeholder={t(selection.mixedRemarks ? 'assignDate.keepRemarks' : 'remark.placeholder')}
      hasHomework={hasHomework}
      activeHomeworkNum={activeHomeworkNum}
      detectedHomeworkNum={detectedHomeworkNum}
      chronologicalNumForDate={chronologicalNumForDate}
      resolvedDocs={resolvedDocs}
      onOpenDocumentPreview={onOpenDocumentPreview}
      locale={locale}
      isRtl={isRtl}
      cycle={cycle}
      classLevel={classLevel}
      t={t}
    />
  );

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      unsaved={{ dirty: isDirty, save: invalidDate || lost ? undefined : handleApply }}
      hideClose={true}
      title={
        <div className="flex items-center justify-between gap-3 w-full">
          <div className="flex flex-col text-start min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-base font-semibold text-foreground truncate font-sans sm:text-[17px]">
                {intent === 'remark' ? t('remark.title') : t('assignDate.title')}
              </span>
              {selectedCount > 1 && (
                <span className="text-[11px] font-semibold text-muted-foreground bg-muted px-1.5 py-0.5 rounded-md font-sans">
                  {number.format(selectedCount)}
                </span>
              )}
            </div>
            {intent === 'remark' && (
              <span className="text-xs text-muted-foreground/80 font-medium">
                {locale === 'ar' ? 'ملاحظات وأنشطة' : locale === 'en' ? 'Notes & activities' : 'Notes & activités'}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {selectedDate && (
              <div className="relative inline-flex items-center">
                <button
                  type="button"
                  className="remark-date-badge"
                  dir="ltr"
                >
                  <span>
                    {(() => {
                      const [y, m, d] = selectedDate.split('-');
                      return y && m && d ? `${d}/${m}/${y}` : selectedDate;
                    })()}
                  </span>
                </button>
                <Input
                  type="date"
                  value={selectedDate}
                  onChange={event => chooseDate(event.target.value)}
                  onClick={e => {
                    try {
                      if (typeof e.currentTarget.showPicker === 'function') e.currentTarget.showPicker();
                    } catch {}
                  }}
                  className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                  aria-label={t('remark.sessionDate')}
                />
              </div>
            )}
            <CloseButton />
          </div>
        </div>
      }
      maxWidth="lg"
      className="paper-form-modal sm:max-w-xl"
      headerClassName="min-h-0"
      footer={
        intent === 'remark' ? (
          <div className="modal-actions">
            <motion.button
              type="button"
              whileTap={{ scale: 0.94 }}
              transition={{ type: 'spring', stiffness: 500, damping: 28 }}
              onClick={handleApplyWithFeedback}
              disabled={lost || isSuccessSaved}
              className="modal-actions__primary bg-primary hover:brightness-110 text-primary-foreground min-w-[120px] inline-flex items-center justify-center gap-2 cursor-pointer transition-[filter,background-color] disabled:opacity-50"
            >
              {savedMark ? (
                <span className="inline-flex items-center gap-1.5 animate-in fade-in duration-150">
                  <svg className="w-4 h-4 stroke-current shrink-0" viewBox="0 0 24 24" fill="none" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round">
                    <polyline points="20 6 9 17 4 12" className="animate-draw-check" />
                  </svg>
                  <span>{locale === 'ar' ? 'تم الحفظ' : locale === 'en' ? 'Saved' : 'Enregistré'}</span>
                </span>
              ) : (
                <span>{t('common.save')}</span>
              )}
            </motion.button>
          </div>
        ) : (
          <div className="modal-actions">
            <motion.button
              type="button"
              whileTap={{ scale: 0.94 }}
              transition={{ type: 'spring', stiffness: 500, damping: 28 }}
              onClick={handleApplyWithFeedback}
              disabled={lost || invalidDate || isSuccessSaved}
              className={`modal-actions__primary flex-1 inline-flex items-center justify-center gap-2 cursor-pointer transition-[filter,background-color] duration-150 hover:brightness-110 disabled:opacity-50 ${
                actionType === 'associate'
                  ? 'bg-primary hover:bg-primary/90 text-primary-foreground'
                  : 'bg-destructive hover:bg-destructive/90 text-destructive-foreground'
              }`}
            >
              {savedMark ? (
                <span className="inline-flex items-center gap-1.5 animate-in fade-in duration-150">
                  <svg className="w-4 h-4 stroke-current shrink-0" viewBox="0 0 24 24" fill="none" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round">
                    <polyline points="20 6 9 17 4 12" className="animate-draw-check" />
                  </svg>
                  <span>{actionType === 'associate' ? (locale === 'ar' ? 'تم التعيين' : 'Assigné') : (locale === 'ar' ? 'تم الإلغاء' : 'Dissocié')}</span>
                </span>
              ) : actionType === 'associate' ? (
                <span>{t('assignDate.applyDate')}</span>
              ) : (
                <span>{t('assignDate.removeDates')}</span>
              )}
            </motion.button>
          </div>
        )
      }
    >
      {lost ? <MovedRowNotice text={remark} />
        : draft.resumed && opening && <ResumedInputNotice onStartOver={() => fill(opening)} />}
      {intent === 'remark' ? (
        <div className="space-y-4 animate-fade-in duration-200">
          {renderRemarque()}

          {/* Warnings if any */}
          {dateWarnings.length > 0 && (
            <div className="space-y-2 rounded-xl border border-amber-500/30 bg-amber-500/[0.08] p-3 text-start animate-fade-in duration-200" role="status">
              {dateWarnings.map((warning, i) => (
                <p key={i} className="flex items-start gap-2 text-[12px] font-medium leading-snug text-amber-800 dark:text-amber-300 font-sans">
                  <AlertTriangle aria-hidden className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                  <span>{warning.message}</span>
                </p>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-6">
          {/* Sleek toggle selector */}
          <Segmented<'associate' | 'dissociate'>
            value={actionType}
            onChange={value => { setActionType(value); setDateChanged(true); }}
            className="grid w-full grid-cols-2"
            options={[
              {
                value: 'associate',
                label: (
                  <span className="flex items-center gap-1.5 font-sans font-bold">
                     {t('assignDate.assign')}
                  </span>
                ),
              },
              {
                value: 'dissociate',
                label: (
                  <span className="flex items-center gap-1.5 font-sans font-bold">
                    {t('assignDate.unassign')}
                  </span>
                ),
              },
            ]}
          />

          {/* Dynamic Section */}
          {actionType === 'associate' ? (
            <div className="space-y-6 animate-fade-in duration-200">
              {/* 1. Quick Presets */}
              <div className="grid grid-cols-3 gap-3">
                <Button
                  type="button"
                  className={`h-11 rounded-xl border py-1 text-sm font-sans font-bold shadow-xs transition-all duration-150 active:scale-95 ${
                    selectedDate === isoFromOffset(-1)
                      ? 'bg-primary text-primary-foreground border-primary'
                      : 'bg-background hover:bg-muted text-foreground border-border'
                  }`}
                  onClick={() => chooseDate(isoFromOffset(-1))}
                >
                  {t('assignDate.yesterday')}
                </Button>
                <Button
                  type="button"
                  className={`h-11 rounded-xl border py-1 text-sm font-sans font-bold shadow-xs transition-all duration-150 active:scale-95 ${
                    selectedDate === isoFromOffset(0)
                      ? 'bg-primary text-primary-foreground border-primary'
                      : 'bg-background hover:bg-muted text-foreground border-border'
                  }`}
                  onClick={() => chooseDate(isoFromOffset(0))}
                >
                  {t('assignDate.today')}
                </Button>
                <Button
                  type="button"
                  className={`h-11 rounded-xl border py-1 text-sm font-sans font-bold shadow-xs transition-all duration-150 active:scale-95 ${
                    selectedDate === isoFromOffset(1)
                      ? 'bg-primary text-primary-foreground border-primary'
                      : 'bg-background hover:bg-muted text-foreground border-border'
                  }`}
                  onClick={() => chooseDate(isoFromOffset(1))}
                >
                  {t('assignDate.tomorrow')}
                </Button>
              </div>

              {/* 2. Date Input(s) */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <label className="block text-sm font-medium text-foreground text-start font-sans">
                    {isRangeOpen ? t('editor.dateRange') : `${t('assignDate.chooseDate')} :`}
                  </label>
                  {!isRangeOpen ? (
                    <button
                      type="button"
                      onClick={() => {
                        setIsRangeOpen(true);
                        setEndDate(selectedDate);
                        setDateChanged(true);
                      }}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:underline cursor-pointer"
                    >
                      <Plus className="size-3.5" />
                      <span>{t('editor.defineRange')}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setIsRangeOpen(false);
                        setEndDate('');
                        setDateChanged(true);
                      }}
                      className="text-xs text-muted-foreground hover:text-destructive inline-flex items-center gap-1 cursor-pointer"
                      title={t('editor.removeRange')}
                    >
                      <X className="size-3.5" />
                      <span>{t('editor.removeRange')}</span>
                    </button>
                  )}
                </div>

                <div className={cn("grid gap-3.5", isRangeOpen ? "grid-cols-1 sm:grid-cols-2" : "grid-cols-1")}>
                  <div className="space-y-1.5">
                    {isRangeOpen && (
                      <label htmlFor="assign-date-input" className="block text-xs font-medium text-muted-foreground text-start font-sans">
                        {t('editor.startDate')} :
                      </label>
                    )}
                    <div className="relative flex items-center justify-between w-full h-12 px-4 rounded-xl border border-border bg-background shadow-sm hover:border-primary/50 transition-colors focus-within:ring-2 focus-within:ring-primary/20">
                      <span className="text-[16px] font-bold tracking-[0.02em] text-foreground" dir="ltr">
                        {selectedDate ? (() => {
                          const [y, m, d] = selectedDate.split('-');
                          return y && m && d ? `${d}/${m}/${y}` : 'JJ/MM/AAAA';
                        })() : 'JJ/MM/AAAA'}
                      </span>
                      <CalendarDays className="w-5 h-5 text-muted-foreground" />
                      <Input
                        id="assign-date-input"
                        type="date"
                        value={selectedDate}
                        onChange={event => chooseDate(event.target.value)}
                        onClick={(e) => {
                          try {
                            if (typeof e.currentTarget.showPicker === 'function') {
                              e.currentTarget.showPicker();
                            }
                          } catch {
                            // fallback if showPicker fails
                          }
                        }}
                        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                      />
                    </div>
                  </div>

                  {isRangeOpen && (
                    <div className="space-y-1.5">
                      <label htmlFor="assign-end-date-input" className="block text-xs font-medium text-muted-foreground text-start font-sans">
                        {t('editor.endDate')} :
                      </label>
                      <div className="relative flex items-center justify-between w-full h-12 px-4 rounded-xl border border-border bg-background shadow-sm hover:border-primary/50 transition-colors focus-within:ring-2 focus-within:ring-primary/20">
                        <span className="text-[16px] font-bold tracking-[0.02em] text-foreground" dir="ltr">
                          {endDate ? (() => {
                            const [y, m, d] = endDate.split('-');
                            return y && m && d ? `${d}/${m}/${y}` : 'JJ/MM/AAAA';
                          })() : 'JJ/MM/AAAA'}
                        </span>
                        <CalendarDays className="w-5 h-5 text-muted-foreground" />
                        <Input
                          id="assign-end-date-input"
                          type="date"
                          min={selectedDate || undefined}
                          value={endDate}
                          onChange={event => { setEndDate(event.target.value); setDateChanged(true); }}
                          onClick={(e) => {
                            try {
                              if (typeof e.currentTarget.showPicker === 'function') {
                                e.currentTarget.showPicker();
                              }
                            } catch {
                              // fallback
                            }
                          }}
                          className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                        />
                      </div>
                    </div>
                  )}
                </div>

                {isRangeOpen && selectedDate && endDate && endDate > selectedDate && (
                  <div className="flex items-center gap-2 pt-0.5">
                    <span className="font-semibold text-foreground px-2.5 py-1 rounded-lg bg-muted/60 border border-border/80 text-xs">
                      {(() => {
                        const effLocale = locale === 'ar' ? 'ar' : locale === 'en' ? 'en' : 'fr';
                        const intersecting = resolveClassSessionDatesInRange(selectedDate, endDate, classId, timetable, timetableClock, lessonsData ?? session.source);
                        return formatPedagogicalDateCell(selectedDate, endDate, effLocale, intersecting);
                      })()}
                    </span>
                  </div>
                )}

                {selection.mixedDates && !dateChanged && <p className="text-xs text-muted-foreground">{t('assignDate.keepDates')}</p>}
              </div>

              {dateWarnings.length > 0 && (
                <div className="space-y-2 rounded-xl border border-amber-500/30 bg-amber-500/[0.08] p-4 text-start animate-fade-in duration-200" role="status">
                  {dateWarnings.map((warning, i) => (
                    <p key={i} className="flex items-start gap-2.5 text-[13px] font-medium leading-snug text-amber-800 dark:text-amber-300 font-sans">
                      <AlertTriangle aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                      <span>{warning.message}</span>
                    </p>
                  ))}
                  <p className="ps-6.5 text-[12px] text-amber-700/90 dark:text-amber-400 font-medium font-sans">
                    {t('assignDate.warningOverride')}
                  </p>
                </div>
              )}
            </div>
          ) : (
            <div className="mx-auto max-w-sm animate-fade-in duration-200 space-y-2 rounded-xl border border-destructive/20 bg-destructive/10 p-5 text-center">
              <div className="inline-flex items-center justify-center w-10 h-10 rounded-xl bg-destructive/15 text-destructive mb-1">
                <CalendarX className="h-5 w-5 stroke-[2.2]" />
              </div>
              <h4 className="text-sm font-bold text-destructive uppercase tracking-wider font-sans">{t('assignDate.removeTitle')}</h4>
              <p className="text-sm text-destructive/80 font-medium leading-relaxed max-w-xs mx-auto font-sans">
                {t('assignDate.removeHint')}
              </p>
            </div>
          )}

          <div className="border-t border-border/60 pt-5">
            {renderRemarque()}
          </div>
        </div>
      )}
    </Modal>
  );
};
