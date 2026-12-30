import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { dequal } from 'dequal';
import { uniq } from 'es-toolkit';
import type { AppConfig, ClassInfo, ContentDirection, LessonsData } from '@/types';
import type { AbsenceSession } from '@/domain/notebook/absenceSessions';
import { logger } from '@/lib/logger';
import { resolveVirtualPageStart } from '@/infrastructure/printing/pageOffset';
import { printDocument, preparePrintContent } from '@/infrastructure/printing/printUtils';
import { collectSessionDates, createPrintSelection, getNewDates, readPrintMeta, recordPrint, savePrintPrefs, sessionPrintSignatures, toSyncedPrintRecord, type PrintPrefs } from '@/infrastructure/printing/printMeta';
import { sessionSummaries, type SessionSummary } from '@/infrastructure/printing/sessionSummaries';
import type { PrintView } from '../PrintView';
import type { PrintMode, PrintOptions } from '../modals/PrintModal';

type NotificationType = 'success' | 'error' | 'info' | 'warning';

const EMPTY_PRINT_STATS = {
    totalDates: 0,
    allDates: [] as string[],
    newDates: [] as string[],
    summaries: {} as Record<string, SessionSummary>,
    printedDates: [] as string[],
    lastPrintedAt: null as string | null,
    prefs: null as PrintPrefs | null,
};

type PrintViewProps = React.ComponentProps<typeof PrintView>;

export interface EditorPrintInput {
  classInfo: ClassInfo;
  /** Classe ouverte : un changement de classe abandonne tout tirage en cours. */
  initialClassId: string;
  config: AppConfig;
  updateConfig: (patch: Partial<AppConfig>) => void;
  lessonsData: LessonsData;
  absenceSessions: AbsenceSession[];
  sessionAnnotationTexts: ReadonlyMap<string, string>;
  contentDirection: ContentDirection;
  isNotebookAwaitingContent: boolean;
  printModalOpen: boolean;
  closeModal: () => void;
  showNotification: (message: string, type: NotificationType) => void;
  t: (key: string, values?: Record<string, string | number>) => string;
  workspaceIsActive: () => boolean;
}

/**
 * Circuit d'impression de l'éditeur : statistiques de la modale, composition
 * figée du document (et du cahier complet virtuel pour numéroter un tirage
 * partiel), lancement, confirmation et mémoire d'impression partagée.
 */
export function useEditorPrint({
  classInfo, initialClassId, config, updateConfig, lessonsData, absenceSessions, sessionAnnotationTexts,
  contentDirection, isNotebookAwaitingContent, printModalOpen, closeModal, showNotification, t, workspaceIsActive,
}: EditorPrintInput) {
  const [printMetaVersion, setPrintMetaVersion] = useState(0);
  const [isPrinting, setIsPrinting] = useState(false);
  const isPrintingRef = useRef(false);
  const [printSnapshot, setPrintSnapshot] = useState<PrintViewProps | null>(null);
  /** Cahier complet composé hors écran pour numéroter un tirage partiel. */
  const [printMeasure, setPrintMeasure] = useState<PrintViewProps | null>(null);
  const [pendingPrintConfirmation, setPendingPrintConfirmation] = useState<{ classId: string; signatures: Record<string, string> } | null>(null);
  useEffect(() => { setPrintSnapshot(null); setPrintMeasure(null); setPendingPrintConfirmation(null); }, [initialClassId]);
  useEffect(() => () => { isPrintingRef.current = false; }, []);

  const printStats = useMemo(() => {
      if (!printModalOpen) return EMPTY_PRINT_STATS;
      const meta = readPrintMeta(classInfo.id, config.printHistory?.[classInfo.id]);
      const allDates = collectSessionDates(lessonsData, absenceSessions);
      const newDates = getNewDates(lessonsData, classInfo.id, meta, absenceSessions, sessionAnnotationTexts);
      return {
          totalDates: allDates.length,
          allDates,
          newDates,
          summaries: sessionSummaries(lessonsData, absenceSessions),
          printedDates: allDates.filter(date => !newDates.includes(date)),
          lastPrintedAt: meta.lastPrintedAt,
          prefs: meta.prefs ?? null,
      };
  }, [printModalOpen, classInfo.id, lessonsData, absenceSessions, sessionAnnotationTexts, printMetaVersion, config.printHistory]);

  /** Dernière configuration connue, lue par les confirmations d'impression asynchrones. */
  const latestConfigRef = useRef(config);
  latestConfigRef.current = config;

  /**
   * Partage la mémoire d'impression de la classe (séances confirmées et mise
   * en page) avec les autres appareils du compte, via les réglages synchronisés.
   */
  const publishPrintHistory = useCallback((classId: string) => {
      const history = latestConfigRef.current.printHistory;
      const record = toSyncedPrintRecord(readPrintMeta(classId, history?.[classId]));
      if (!record || dequal(history?.[classId], record)) return;
      updateConfig({ printHistory: { ...(history ?? {}), [classId]: record } });
  }, [updateConfig]);

  const handleExecutePrint = useCallback((mode: PrintMode, options: PrintOptions, selectedDates?: string[]) => {
      if (isPrintingRef.current || !workspaceIsActive()) return;

      const classId = classInfo.id;
      if (isNotebookAwaitingContent && absenceSessions.length === 0) {
          showNotification(t('editorNotice.noPrintContent'), 'info');
          return;
      }
      const allDates = collectSessionDates(lessonsData, absenceSessions);
      const printMeta = readPrintMeta(classId, config.printHistory?.[classId]);
      const newDates = getNewDates(lessonsData, classId, printMeta, absenceSessions, sessionAnnotationTexts);
      // Classeur continu : un titre ouvert par une séance antérieure n'est pas répété.

      let selection: LessonsData | null = null;
      let datesToRecord: string[] = allDates;
      if (mode === 'new') {
          if (newDates.length === 0) {
              showNotification(t('editorNotice.noNewSession'), 'info');
              return;
          }
          selection = createPrintSelection(lessonsData, newDates, config.contentNumbering ?? true);
          datesToRecord = newDates;
      } else if (mode === 'custom') {
          if (!selectedDates || selectedDates.length === 0) {
              showNotification(t('editorNotice.selectSession'), 'info');
              return;
          }
          const currentDates = new Set(allDates);
          const validSelectedDates = uniq(selectedDates.filter(date => currentDates.has(date))).sort();
          if (validSelectedDates.length === 0) {
              showNotification(t('editorNotice.selectionUnavailable'), 'info');
              return;
          }
          selection = createPrintSelection(lessonsData, validSelectedDates, config.contentNumbering ?? true);
          datesToRecord = validSelectedDates;
      }

      const currentSignatures = sessionPrintSignatures(lessonsData, absenceSessions, sessionAnnotationTexts);
      const signatures = Object.fromEntries(datesToRecord.map(date => [date, currentSignatures[date]]));

      isPrintingRef.current = true;
      setIsPrinting(true);

      savePrintPrefs(classId, {
        textSize: options.textSize,
        lineSpacing: options.lineSpacing,
        pageNumbers: options.pageNumbers,
        colorContent: options.colorContent ?? false,
        headerMode: options.headerMode,
      }, config.printHistory?.[classId]);
      publishPrintHistory(classId);

      // Tirage partiel : le cahier complet est composé virtuellement pour que la
      // première feuille porte le numéro qu'elle aurait dans le classeur, et
      // que l'en-tête « 1re page » ne sorte que sur la vraie première page.
      const needsPageOffset = selection !== null && (options.pageNumbers || options.headerMode === 'first');
      flushSync(() => {
          setPrintSnapshot({ lessonsData: selection ?? lessonsData, annotationLessons: lessonsData, sessionAnnotations: sessionAnnotationTexts, absenceSessions: absenceSessions.filter(session => datesToRecord.includes(session.date)), classInfo, config, contentDirection, newlyAddedIds: [], ...options });
          setPrintMeasure(needsPageOffset ? { lessonsData, sessionAnnotations: sessionAnnotationTexts, absenceSessions, classInfo, config, contentDirection, newlyAddedIds: [], ...options, measure: true } : null);
          closeModal();
      });

      const launchPrint = async () => {
          try {
              if (needsPageOffset) {
                  const pageNumberStart = await resolveVirtualPageStart(datesToRecord, preparePrintContent);
                  if (!workspaceIsActive()) return;
                  flushSync(() => {
                      setPrintMeasure(null);
                      setPrintSnapshot(current => current && { ...current, pageNumberStart });
                  });
              }
              const root = document.querySelector<HTMLElement>('.print-document.print-only');
              if (!root) throw new Error('Print document missing');
              await preparePrintContent(root);
              if (!workspaceIsActive()) return;

              const outcome = await printDocument();
              if (!workspaceIsActive()) return;
              if (outcome === 'cancelled') { setPrintSnapshot(null); return; }
              if (outcome === 'failed') {
                  setPrintSnapshot(null);
                  showNotification(t('editorNotice.printUnavailable'), 'error');
                  return;
              }

              if (outcome === 'confirmation-required') {
                  setPendingPrintConfirmation({ classId, signatures });
                  return;
              }
              const historySaved = recordPrint(classId, signatures, latestConfigRef.current.printHistory?.[classId]);
              if (historySaved) publishPrintHistory(classId);
              if (!historySaved) {
                  showNotification(t('editorNotice.printHistoryError'), 'warning');
              }
              setPrintSnapshot(null);
          } catch (error) {
              setPrintSnapshot(null);
              setPrintMeasure(null);
              if (!workspaceIsActive()) return;
              logger.error('Échec inattendu du circuit d’impression.', error);
              showNotification(t('editorNotice.printPrepareError'), 'error');
          } finally {
              setPrintMeasure(null);
              isPrintingRef.current = false;
              setIsPrinting(false);
              setPrintMetaVersion(version => version + 1);
          }
      };

      void launchPrint();
  }, [classInfo, config, contentDirection, lessonsData, absenceSessions, sessionAnnotationTexts, isNotebookAwaitingContent, closeModal, showNotification, t, workspaceIsActive, publishPrintHistory]);

  const printConfirmation = {
    open: pendingPrintConfirmation !== null,
    onOpenChange: (open: boolean) => {
      if (!open) {
        setPendingPrintConfirmation(null);
        setPrintSnapshot(null);
      }
    },
    onConfirm: () => {
      const current = pendingPrintConfirmation;
      setPendingPrintConfirmation(null);
      setPrintSnapshot(null);
      if (!current || !workspaceIsActive()) return;
      if (!recordPrint(current.classId, current.signatures, latestConfigRef.current.printHistory?.[current.classId])) {
        showNotification(t('editorNotice.printHistoryError'), 'warning');
      } else {
        publishPrintHistory(current.classId);
      }
      setPrintMetaVersion(version => version + 1);
    },
  };

  return { isPrinting, printStats, printSnapshot, printMeasure, printConfirmation, handleExecutePrint };
}
