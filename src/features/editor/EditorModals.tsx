import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { AppConfig, ClassInfo, LessonsData, Indices, ContentDirection, LessonItem, TopLevelItem, Section, SubSection, SubSubSection } from '@/types';
import { useLocale } from '@/i18n/LocaleProvider';
import type { ContentDraft } from '@/domain/notebook/contentDraft';
import { Skeleton } from '@/components/ui/skeleton';
import type { SessionPatch } from '@/domain/notebook/sessionEditing';
import type { SessionEditorState } from './hooks/useSessionAssignment';
import type { ExportableChapterOption } from './modals/DataTransferModal';
import type { NotebookDocumentPreview } from '@/domain/evaluations/assessmentSync';
import type { SessionRemarkEntry } from '@/domain/evaluations/sessionActivityRemarks';
import { homeworkMoments } from '@/domain/evaluations/homeworkCycle';
import { editorModals } from './editorModalLoading';

const DataTransferModal = lazy(() => editorModals.dataTransfer().then(module => ({ default: module.DataTransferModal })));
const ManageLessonsModal = lazy(() => editorModals.manageLessons().then(module => ({ default: module.ManageLessonsModal })));
const GuideModal = lazy(() => editorModals.guide().then(module => ({ default: module.GuideModal })));
const AssignDateModal = lazy(() => editorModals.assignDate().then(module => ({ default: module.AssignDateModal })));
const ContentModal = lazy(() => editorModals.content().then(module => ({ default: module.ContentModal })));
const ClassEvaluationsSheet = lazy(() => editorModals.evaluations().then(module => ({ default: module.ClassEvaluationsSheet })));

interface EditorModalsProps {
  activeModal: string | null;
  handleModalClose: () => void;
  handleImport: (data: unknown, mode: 'replace' | 'append') => Promise<boolean> | boolean;
  /** `null` = tout le cahier ; sinon, les positions des blocs cochés. */
  handleExportData: (chapters: number[] | null) => void;
  /** Blocs de premier niveau du cahier ouvert, pour la liste d'export. */
  exportChapters: ExportableChapterOption[];
  lessonsData: LessonsData;
  handleUpdateLessons: (newLessons: LessonsData) => void;
  handleEvaluationsLessonsChange?: (newLessons: LessonsData) => void;
  config: AppConfig;
  onConfigChange: (patch: Partial<AppConfig>) => void;
  sessionEditor: SessionEditorState | null;
  onApplySession: (patch: SessionPatch) => void;
  handleConfirmAddContent: (type: string, data: ContentDraft) => void;
  selectedIndices: Indices[];
  /** validation intelligente : renvoie les alertes pour une date donnée */
  getDateWarnings?: (date: string) => { type: string; message: string }[];
  /** même validation, filtrée pour l'affichage : jamais d'alerte sur une séance passée */
  classInfo: ClassInfo;
  contentDirection?: ContentDirection;
  editingItem: LessonItem | TopLevelItem | Section | SubSection | SubSubSection | null;
  editingTitleOnly: boolean;
  editingTitleField: 'title' | 'name';
  editingCount: number;
  editingKey?: string;
  handleConfirmContentEdit: (value: Partial<LessonItem> & { name?: string }) => void;
  /** remarque de la séance : valeur courante, nombre de lignes combinées, écriture */
  getSessionAnnotation?: (date?: string) => string | undefined;
  getSessionRemarkEntries?: (date?: string) => readonly SessionRemarkEntry[];
  getSessionDocuments?: (date: string) => readonly NotebookDocumentPreview[] | undefined;
  onOpenDocumentPreview?: (preview: NotebookDocumentPreview) => void;
}

/**
 * Chargement d'une modale : le voile et la carte de la fenêtre à venir, à la même
 * place (en bas sur téléphone, au centre ailleurs). Rien ne s'affiche si le
 * module arrive vite (page-loading.css).
 */
const ModalFallback = () => {
  const { t } = useLocale();
  return (
    <div role="status" aria-live="polite" className="modal-loading-fallback">
      <div className="modal-loading-card">
        <span className="sr-only">{t('common.loading')}</span>
        <Skeleton className="h-5 w-40 rounded-full" />
        <Skeleton className="h-11 w-full rounded-xl" />
        <Skeleton className="h-24 w-full rounded-xl" />
        <Skeleton className="ms-auto h-11 w-32 rounded-xl" />
      </div>
    </div>
  );
};

export const EditorModals: React.FC<EditorModalsProps> = ({
  activeModal,
  handleModalClose,
  handleImport,
  handleExportData,
  exportChapters,
  lessonsData,
  handleUpdateLessons,
  handleEvaluationsLessonsChange,
  config,
  onConfigChange,
  sessionEditor,
  onApplySession,
  handleConfirmAddContent,
  selectedIndices,
  getDateWarnings,
  classInfo,
  contentDirection,
  editingItem,
  editingTitleOnly,
  editingTitleField,
  editingCount,
  editingKey,
  handleConfirmContentEdit,
  getSessionAnnotation,
  getSessionRemarkEntries,
  getSessionDocuments,
  onOpenDocumentPreview,
}) => {
  // Garde la dernière modale montée (isOpen=false) le temps de l'animation de
  // sortie : Radix démonte alors son contenu après la transition. Les props
  // restent fraîches (rebuilt à chaque rendu pendant que la modale est active).
  const [lastType, setLastType] = useState<string | null>(null);
  const lastTypeRef = useRef<string | null>(null);
  lastTypeRef.current = lastType;
  // Une fermeture vide la séance éditée : sa fenêtre garde la dernière le temps de sortir.
  const lastSession = useRef(sessionEditor);
  if (sessionEditor) lastSession.current = sessionEditor;
  // État du cycle donné → corrigé de chaque devoir maison de la classe :
  // la modale de séance n'offre la correction que des devoirs qui l'attendent.
  const homeworkMomentList = useMemo(() => homeworkMoments(config, classInfo.id), [config, classInfo.id]);

  useEffect(() => {
    if (activeModal) {
      setLastType(activeModal);
      return;
    }
    if (!lastTypeRef.current) return;
    const timer = window.setTimeout(() => setLastType(null), 260);
    return () => window.clearTimeout(timer);
  }, [activeModal]);

  const buildModal = (type: string, isOpen: boolean): React.ReactNode => {
    switch (type) {
      case 'dataTransfer':
        return <DataTransferModal isOpen={isOpen} onClose={handleModalClose} onImport={handleImport} onExport={handleExportData} chapters={exportChapters} />;
      case 'manageLessons':
        return <ManageLessonsModal isOpen={isOpen} onClose={handleModalClose} lessons={lessonsData} onUpdate={handleUpdateLessons} config={config} onConfigChange={onConfigChange} />;
      case 'guide':
        return <GuideModal isOpen={isOpen} onClose={handleModalClose} />;
      case 'assignDate': {
        const session = sessionEditor ?? lastSession.current;
        if (!session) return null;
        return (
          <AssignDateModal
            isOpen={isOpen}
            onClose={handleModalClose}
            onApply={onApplySession}
            session={session}
            getDateWarnings={getDateWarnings}
            classId={classInfo.id}
            cycle={classInfo.cycle}
            classLevel={classInfo.level || classInfo.name}
            timetable={config.timetable}
            timetableClock={config.timetableClock}
            lessonsData={lessonsData}
            sessionAnnotation={getSessionAnnotation?.(session.selection.date)}
            getSessionAnnotation={getSessionAnnotation}
            getSessionRemarkEntries={getSessionRemarkEntries}
            homeworkMoments={homeworkMomentList}
            sessionDocuments={session.selection.date ? getSessionDocuments?.(session.selection.date) : undefined}
            getSessionDocuments={getSessionDocuments}
            onOpenDocumentPreview={onOpenDocumentPreview}
          />
        );
      }
      case 'addContent':
        return (
          <ContentModal key="create"
            isOpen={isOpen}
            onClose={handleModalClose}
            onConfirm={handleConfirmAddContent}
            lessonsData={lessonsData}
            selectedIndices={selectedIndices.length > 0 ? selectedIndices[selectedIndices.length - 1] : null}
            subject={classInfo.subject}
            contentDirection={contentDirection}
            classId={classInfo.id}
            cycle={classInfo.cycle}
            classLevel={classInfo.level || classInfo.name}
            timetable={config.timetable}
            timetableClock={config.timetableClock}
          />
        );
      case 'editContent':
        return (
          <ContentModal key="edit" mode="edit"
            isOpen={isOpen}
            onClose={handleModalClose}
            item={editingItem}
            rowKey={editingKey}
            onSave={handleConfirmContentEdit}
            subject={classInfo.subject}
            contentDirection={contentDirection}
            titleOnly={editingTitleOnly}
            titleField={editingTitleField}
            affectedCount={editingCount}
            classId={classInfo.id}
            cycle={classInfo.cycle}
            classLevel={classInfo.level || classInfo.name}
            timetable={config.timetable}
            timetableClock={config.timetableClock}
            lessonsData={lessonsData}
          />
        );
      case 'evaluations':
        return (
          <ClassEvaluationsSheet
            open={isOpen}
            onOpenChange={open => { if (!open) handleModalClose(); }}
            classInfo={classInfo}
            config={config}
            onConfigChange={onConfigChange}
            lessonsData={lessonsData}
            onLessonsChange={handleEvaluationsLessonsChange ?? handleUpdateLessons}
          />
        );
      default:
        return null;
    }
  };

  const renderedType = activeModal ?? lastType;
  if (!renderedType) return null;

  const isOpen = activeModal === renderedType;

  return (
    <Suspense fallback={<ModalFallback />}>
      {buildModal(renderedType, isOpen)}
    </Suspense>
  );
};
