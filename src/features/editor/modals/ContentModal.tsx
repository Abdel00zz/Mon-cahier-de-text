import React, { useState, useMemo, useEffect, useRef, useId } from 'react';
import { Modal } from '@/components/ui/modal';
import { Button } from '@/components/ui/button';
import { MathText } from '@/components/ui/math-text';
import { ContentDirection, Cycle, Indices, LessonsData, TopLevelType } from '@/types';
import { TOP_LEVEL_TYPE_CONFIG, TYPE_MAP } from '@/constants';
import { findItem } from '@/domain/notebook/dataUtils';
import { nextAssessmentNumber } from '@/domain/evaluations/assessmentNumbering';
import { extractDateRange } from '@/domain/evaluations/dateRange';
import { todayInMorocco } from '@/domain/calendar/calendarDates';
import { ArrowLeft, MapPin } from 'lucide-react';
import { useLocale } from '@/i18n/LocaleProvider';
import { translateLocaleMessage } from '@/i18n/messages';
import { isKindOffered } from '@/domain/evaluations/kindAvailability';

import { ContentFields } from './ContentFields';
import { ContentTypePicker } from './ContentTypePicker';
import { contentChanges, contentDraftChanged, contentFields, contentInput, createContentDraft, splitContentInput,
  type ContentDraft, type EditableContent } from '@/domain/notebook/contentDraft';
import { MovedRowNotice, ResumedInputNotice } from '@/components/ui/input-notices';
import { formDraftKey } from '@/infrastructure/storage/formDrafts';
import { useFormDraft } from '@/hooks/useFormDraft';
import { formatPedagogicalDateCell } from '@/domain/evaluations/notebookSyncBridge';
import { resolveClassSessionDatesInRange } from '@/domain/notebook/classSessionDates';
import type { TimetableEntry, TimetableClockPolicy } from '@/types';
import './paperFormModal.css';


interface EditContentModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** `null` pendant que la fenêtre est ouverte : la ligne a disparu du cahier reçu. */
  item: EditableContent | null;
  /** Place de la ligne, pour retrouver son brouillon après une coupure. */
  rowKey?: string;
  onSave: (value: ContentDraft) => void;
  subject?: string;
  contentDirection?: ContentDirection;
  titleOnly?: boolean;
  titleField?: 'title' | 'name';
  affectedCount?: number;
  classId?: string;
  timetable?: TimetableEntry[];
  timetableClock?: TimetableClockPolicy;
  lessonsData?: LessonsData;
  cycle?: Cycle;
}
const EMPTY_LESSONS: LessonsData = [];

interface AddContentModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: (type: string, data: ContentDraft) => void;
  lessonsData: LessonsData;
  selectedIndices: Indices | null;
  /** matière de la classe : restreint les types de contenu proposés */
  subject?: string;
  /** sens d'écriture du cahier : les éléments ajoutés suivent cette langue (FR/AR). */
  contentDirection?: ContentDirection;
  classId?: string;
  timetable?: TimetableEntry[];
  timetableClock?: TimetableClockPolicy;
  /** cycle d'enseignement : restreint les natures spécifiques (ex: la colle en prépa). */
  cycle?: Cycle;
  /** niveau officiel ou nom de la classe : l'examen blanc n'est offert qu'aux années d'examen. */
  classLevel?: string;
}

const isStructure = (type: string | null) => type === 'section' || type === 'subsection' || type === 'subsubsection';
const isBlock = (type: string | null) => Boolean(type && TOP_LEVEL_TYPE_CONFIG[type as TopLevelType]);
const NOTHING: ContentDraft = {};

const getElementTypeFromIndices = (data: LessonsData, indices: Indices): string | null => {
  if (indices.itemIndex !== undefined) return 'item';
  if (indices.subsubsectionIndex !== undefined) return 'subsubsection';
  if (indices.subsectionIndex !== undefined) return 'subsection';
  if (indices.sectionIndex !== undefined) return 'section';
  if (indices.chapterIndex !== undefined) return data[indices.chapterIndex]?.type || null;
  return null;
};


type ContentModalProps = AddContentModalProps | (EditContentModalProps & { mode: 'edit' });

/** Une seule modale et un seul formulaire, avec deux intentions explicites. */
export const ContentModal: React.FC<ContentModalProps> = (props) => {
  const { isOpen, onClose, subject, contentDirection, cycle } = props;
  const classLevel = 'classLevel' in props ? props.classLevel : undefined;
  /** Une seule règle pour toutes les portes : la nature est-elle proposée à cette classe ? */
  const offered = (type: string) => isKindOffered(type, { cycle, level: classLevel });
  const edit = 'mode' in props ? props : null;
  const lessonsData = ('lessonsData' in props && props.lessonsData) ? props.lessonsData : EMPTY_LESSONS;
  const selectedIndices = 'selectedIndices' in props ? props.selectedIndices : null;
  const { t } = useLocale();
  const tc = (key: string, values?: Record<string, string | number>): string =>
    translateLocaleMessage(contentDirection === 'rtl' ? 'ar' : 'fr', key, values);
  const isEditing = edit !== null;
  /** Version de départ, figée à l'ouverture : une synchronisation ne remet jamais la saisie à zéro. */
  const [original, setOriginal] = useState<ContentDraft>(() => edit?.item ? createContentDraft(edit.item, edit.titleOnly, edit.titleField) : NOTHING);
  const [stage, setStage] = useState<'select' | 'form'>(isEditing ? 'form' : 'select');
  const [selectedType, setSelectedType] = useState<string | null>(isEditing ? (original.type === 'free' ? 'free' : 'item') : null);
  const [formData, setFormData] = useState<ContentDraft>(original);
  /** Texte déjà écrit que le type choisi n'affiche pas : il revient avec un type qui le montre. */
  const [waiting, setWaiting] = useState<ContentDraft>(NOTHING);
  const initialFocusRef = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const formId = useId();
  // Titre numéroté automatiquement : il suit la date choisie (numérotation du
  // plan par semestre) tant que l'enseignant ne l'a pas réécrit lui-même.
  const autoTitle = useRef<string | null>(null);
  const typed = contentInput(formData, isEditing || autoTitle.current === null ? original : { ...original, title: autoTitle.current });
  const isDirty = isEditing ? contentDraftChanged(formData, original) : Object.keys(typed).length + Object.keys(waiting).length > 0;
  const draftValue = useMemo(() => ({ type: selectedType, form: isEditing ? formData : { ...waiting, ...typed } }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `typed` découle de `formData`.
    [selectedType, isEditing, formData, waiting]);
  const draft = useFormDraft({ open: isOpen, dirty: isDirty, value: draftValue });
  const lost = isOpen && edit !== null && !edit.item;

  useEffect(() => {
    if (!isOpen || stage !== 'form') return;
    const timer = window.setTimeout(() => initialFocusRef.current?.focus(), 80);
    return () => window.clearTimeout(timer);
  }, [isOpen, stage, selectedType]);

  // Context-aware selection details
  const { selectedItem, selectedElementType } = useMemo(() => {
    if (!selectedIndices || !isOpen) return { selectedItem: null, selectedElementType: null };
    try {
      const { item } = findItem(lessonsData, selectedIndices);
      return { selectedItem: item, selectedElementType: getElementTypeFromIndices(lessonsData, selectedIndices) };
    } catch {
      return { selectedItem: null, selectedElementType: null };
    }
  }, [selectedIndices, lessonsData, isOpen]);

  const targetLocationLabel = useMemo(() => {
    if (!selectedIndices || !isOpen) return t('addContent.atEnd');
    try {
      const { item } = findItem(lessonsData, selectedIndices);
      if (!item) return t('addContent.atEnd');
      const itemAny = item as any;
      const displayTitle = itemAny.title || itemAny.name || (itemAny.type ? tc(`contentType.${itemAny.type}`) : t('addContent.item'));
      return t('addContent.afterItem', { title: displayTitle });
    } catch {
      return t('addContent.atEnd');
    }
  }, [selectedIndices, lessonsData, isOpen, t, contentDirection]);

  // Le devoir maison se nomme simplement « Devoir maison » dans l'ajout de contenu.
  const typeName = (type: string) => tc(type === 'devoir_maison' ? 'addContent.homework' : `manageLessons.type.${type}`);

  let modalTitle = t('addContent.title');
  if (stage !== 'select' && selectedType) {
    const config = TOP_LEVEL_TYPE_CONFIG[selectedType as TopLevelType];
    if (config) {
      modalTitle = t('addContent.addType', { type: typeName(selectedType) });
    } else if (selectedType === 'section') {
      modalTitle = t('addContent.addType', { type: t('addContent.section') });
    } else if (selectedType === 'subsection') {
      modalTitle = t('addContent.addType', { type: t('addContent.subsection') });
    } else if (selectedType === 'subsubsection') {
      modalTitle = t('addContent.addType', { type: t('addContent.subsubsection') });
    } else if (selectedType === 'item') {
      modalTitle = t('addContent.addType', { type: t('addContent.item') });
    } else if (selectedType === 'free') {
      modalTitle = t('addContent.free');
    }
  }

  const autoNumbered = (type: string | null): type is string =>
    Boolean(type && TOP_LEVEL_TYPE_CONFIG[type as TopLevelType]?.autoNumber && type !== 'devoir_maison');
  const numberedTitle = (type: string, referenceDate: string) =>
    `${typeName(type)} ${nextAssessmentNumber(lessonsData, type, referenceDate)}`;

  useEffect(() => {
    if (isEditing || !autoNumbered(selectedType) || !formData.date) return;
    if (formData.title !== autoTitle.current) return;
    const next = numberedTitle(selectedType, extractDateRange(formData.date).startDate ?? formData.date);
    if (next === formData.title) return;
    autoTitle.current = next;
    setFormData(draft => ({ ...draft, title: next }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [formData.date]);

  /** Formulaire proposé pour ce type, avec ce qui a déjà été écrit. */
  const openForm = (type: string, written: ContentDraft) => {
    let proposed: ContentDraft = {};
    autoTitle.current = null;
    if (isBlock(type)) {
      // Référence : la séance après laquelle on insère, sinon aujourd'hui.
      const anchorDate = extractDateRange((selectedItem as { date?: string } | null)?.date).startDate;
      proposed.title = autoNumbered(type) ? numberedTitle(type, anchorDate ?? todayInMorocco()) : typeName(type);
      if (autoNumbered(type)) autoTitle.current = proposed.title;
    } else if (type === 'item') {
      // Contexte : si l'on ajoute après un élément, on hérite de son type pour aller plus vite.
      const anchorType = selectedElementType === 'item' && selectedItem && (selectedItem as any).type;
      proposed.type = anchorType && anchorType !== 'free' && Object.values(TYPE_MAP).includes(anchorType) ? anchorType : 'exercice';
    } else if (type === 'free') {
      proposed = { type: 'free', title: '', description: '' };
    }
    const { shown, waiting: rest } = splitContentInput(written,
      contentFields(type, isBlock(type) || isStructure(type), isStructure(type) ? 'name' : 'title', isBlock(type)));
    setSelectedType(type);
    setOriginal(proposed);
    setFormData({ ...proposed, ...shown });
    setWaiting(rest);
    setStage('form');
  };
  const handleSelectType = (type: string) => openForm(type, { ...waiting, ...typed });

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (edit?.titleOnly) {
      const field = edit.titleField ?? 'title';
      if (edit.item && isDirty) edit.onSave({ [field]: formData[field] ?? '' });
      return;
    }
    const finalData = { ...formData };
    if (finalData.date && finalData.endDate && finalData.endDate > finalData.date) {
      const localeCode = contentDirection === 'rtl' ? 'ar' : 'fr';
      const lessons = 'lessonsData' in props ? props.lessonsData : undefined;
      const classId = 'classId' in props ? props.classId : undefined;
      const timetable = 'timetable' in props ? props.timetable : undefined;
      const timetableClock = 'timetableClock' in props ? props.timetableClock : undefined;
      const intersecting = resolveClassSessionDatesInRange(finalData.date, finalData.endDate, classId, timetable, timetableClock, lessons);
      finalData.date = formatPedagogicalDateCell(finalData.date, finalData.endDate, localeCode, intersecting);
    }
    if (edit) {
      const changes = contentChanges(formData, original);
      if (edit.item && isDirty) edit.onSave('date' in changes ? { ...changes, date: finalData.date } : changes);
    } else if (selectedType && 'onConfirm' in props) {
      props.onConfirm(selectedType, finalData);
    }
  };

  const structure = isStructure(selectedType);
  const titleOnly = edit ? Boolean(edit.titleOnly) : structure || isBlock(selectedType);
  const titleField = edit ? (edit.titleField ?? 'title') : structure ? 'name' : 'title';
  const canEditDate = edit ? !titleOnly : isBlock(selectedType);
  const renderForm = () => <ContentFields value={formData} onChange={setFormData} subject={subject}
    contentDirection={contentDirection} titleOnly={titleOnly} titleField={titleField}
    titleRequired={!edit && titleOnly} titleRef={initialFocusRef} canEditDate={canEditDate} />;

  // Check constraints
  const canAddSection = useMemo(() => {
    return selectedElementType === 'chapter' ||
      selectedElementType === 'section' ||
      (selectedElementType &&
        (selectedElementType.startsWith('evaluation_') ||
          selectedElementType.startsWith('devoir_') ||
          selectedElementType.startsWith('controle_') ||
          selectedElementType === 'oral' ||
          selectedElementType === 'colle' ||
          selectedElementType === 'examen_blanc' ||
          selectedElementType === 'olympiade' ||
          selectedElementType === 'concours' ||
          selectedElementType.startsWith('correction_')));
  }, [selectedElementType]);

  const canAddSubsection = selectedElementType === 'section' || selectedElementType === 'subsection';
  const canAddSubsubsection = selectedElementType === 'subsection' || selectedElementType === 'subsubsection';

  const canAddItem = useMemo(() => {
    if (!selectedItem) return false;
    // Après une feuille, l'insertion cible sa liste parente, pas la feuille.
    // Vaut aussi pour la dernière occurrence d'un contenu fusionné.
    if (selectedIndices?.itemIndex !== undefined) return true;
    // Section / sous-section / sous-sous-section possèdent déjà `items`.
    if ('items' in selectedItem || 'name' in selectedItem) return true;
    // Un chapitre peut aussi recevoir des items directement, sans section.
    return selectedElementType === 'chapter';
  }, [selectedItem, selectedElementType, selectedIndices]);

  /** Un formulaire interrompu se rouvre tel quel ; si son type n'a pas sa place ici, le texte attend un autre type. */
  const available = (type: string) => type === 'item' ? canAddItem : type === 'section' ? Boolean(canAddSection)
    : type === 'subsection' ? canAddSubsection : type === 'subsubsection' ? canAddSubsubsection : type === 'free' || offered(type);
  const restart = (start: ContentDraft) => {
    autoTitle.current = null;
    setStage(isEditing ? 'form' : 'select');
    setSelectedType(isEditing ? (start.type === 'free' ? 'free' : 'item') : null);
    setOriginal(start);
    setFormData(start);
    setWaiting(NOTHING);
  };
  const seeded = useRef(false);
  useEffect(() => {
    if (!isOpen) { seeded.current = false; return; }
    if (seeded.current) return;
    seeded.current = true;
    const start = edit?.item ? createContentDraft(edit.item, edit.titleOnly, edit.titleField) : NOTHING;
    restart(start);
    const saved = draft.take(formDraftKey('content', `${props.classId ?? ''}:${edit ? edit.rowKey ?? '' : 'new'}`, edit ? start : undefined));
    if (!saved) return;
    if (isEditing) setFormData(saved.form);
    else if (saved.type && available(saved.type)) openForm(saved.type, saved.form);
    else setWaiting(saved.form);
  });

  const titleRequired = !edit && titleOnly;
  const complete = stage === 'form' && !lost && !(titleRequired && !String(formData[titleField] ?? '').trim())
    && !(formData.date && formData.endDate && formData.endDate < formData.date);

  const titleNode = (
    <div className="flex items-center gap-3">
      {stage === 'form' && !edit && (
        <button
          type="button"
          onClick={() => setStage('select')}
          className="btn-back flex h-11 w-11 items-center justify-center rounded-xl text-muted-foreground hover:text-foreground hover:bg-muted/70 active:scale-95 transition-all shrink-0 cursor-pointer"
          aria-label={t('addContent.back')}
        >
          <ArrowLeft className="h-4.5 w-4.5 stroke-[2.2] rtl:rotate-180" />
        </button>
      )}
      <span className="text-base sm:text-[17px] font-semibold tracking-tight text-foreground truncate" title={modalTitle}>
        {modalTitle}
      </span>
    </div>
  );

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      unsaved={{ dirty: isDirty, save: complete ? () => formRef.current?.requestSubmit() : undefined }}
      title={edit ? t(titleOnly ? 'editContent.titleOnlyTitle' : 'editContent.title') : titleNode}
      description={edit
        ? (edit.affectedCount && edit.affectedCount > 1 ? t('editContent.sharedDescription', { count: edit.affectedCount }) : undefined)
        : t('addContent.subtitle')}
      maxWidth="2xl"
      className={stage === 'select' ? "paper-form-modal sm:max-w-2xl" : "paper-form-modal content-form-modal sm:max-w-xl"}
      footer={
        stage === 'form' ? (
          <div className="content-modal__actions modal-actions">
            {edit && (
              <Button
                type="button"
                variant="tinted"
                size="modal"
                className="modal-actions__lead"
                disabled={!isDirty}
                onClick={() => setFormData(original)}
              >
                {t('editContent.reset')}
              </Button>
            )}
            <Button
              type="submit"
              form={formId}
              size="modal"
              disabled={lost || (isEditing && !isDirty)}
              className="btn-submit modal-actions__primary"
            >
              {t(edit ? 'common.save' : 'addContent.insert')}
            </Button>
          </div>
        ) : undefined
      }
    >
      {lost ? <MovedRowNotice text={[formData.title ?? formData.name, formData.description].filter(Boolean).join('\n')} />
        : draft.resumed && <ResumedInputNotice fresh={!edit} onStartOver={() => restart(edit ? original : NOTHING)} />}
      {/* Context Target Banner */}
      {!edit && (
        <div className="insertion-point-box mb-5 flex items-center gap-3.5 rounded-[18px] bg-muted/50 border border-border p-3 sm:px-4.5 sm:py-3.5 text-xs shadow-2xs">
          <div className="icon-pin-wrap flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-card text-muted-foreground border border-border">
            <MapPin className="h-4.5 w-4.5 stroke-[2.2]" />
          </div>
          <div className="insertion-point-text min-w-0 flex-1">
            <strong className="block text-[13.5px] font-semibold text-foreground leading-tight">
              {t('addContent.insertionPoint')}
            </strong>
            <span className="mt-0.5 block text-[12.5px] text-muted-foreground leading-snug" dir={contentDirection}>
              <MathText source={targetLocationLabel}>{targetLocationLabel}</MathText>
            </span>
          </div>
        </div>
      )}

      {stage === 'select' ? (
        <ContentTypePicker
          t={t}
          tc={tc}
          typeName={typeName}
          offered={offered}
          canAddSection={Boolean(canAddSection)}
          canAddSubsection={canAddSubsection}
          canAddSubsubsection={canAddSubsubsection}
          canAddItem={canAddItem}
          onSelect={handleSelectType}
        />
      ) : (
        <form ref={formRef} id={formId} onSubmit={handleSubmit} className="space-y-4 pb-2">
          {renderForm()}
        </form>
      )}
    </Modal>
  );
};
