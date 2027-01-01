import { useCallback, useRef, useState } from 'react';
import type { Draft } from 'immer';
import type { AppLocale, Indices, LessonsData } from '@/types';
import { applySessionEdit, readSessionSelection, type SessionPatch } from '@/domain/notebook/sessionEditing';
import { dateOrderWarnings, selectionDateOrder } from '@/domain/calendar/dateOrder';
import type { DateWarning } from '@/domain/calendar/dateValidation';
import { relocateTargets } from '@/domain/notebook/relocateTargets';
import type { HistoryEffects } from './useHistoryState';

export interface SessionEditorState {
  selection: NonNullable<ReturnType<typeof readSessionSelection>>;
  intent: 'date' | 'remark';
  patch?: SessionPatch;
  source: LessonsData;
  absenceDate?: string;
  /** La ligne a changé sur un autre appareil : le texte reste affiché, sans pouvoir écraser l'autre. */
  lost?: boolean;
}

interface Options {
  lessonsData: LessonsData;
  locale: AppLocale;
  setState: (recipe: (draft: Draft<LessonsData>) => void, action: string, effects?: HistoryEffects) => void;
  getDateWarnings: (date: string) => DateWarning[];
  getSelectionWarnings?: (source: LessonsData, targets: readonly Indices[], patch: SessionPatch) => DateWarning[];
  isActive: () => boolean;
  onOpen: () => void;
  onClose: () => void;
  onSaved: () => void;
  onActivityRemarks?: (patch: SessionPatch, session: SessionEditorState) => HistoryEffects | undefined;
  onAbsenceRemark?: (date: string, remark: string) => void;
  onStale: () => void;
}

/**
 * Un cahier reçu pendant la saisie remplace `source`. La même séance est retrouvée dans la
 * version reçue ; `null` si elle a disparu ou si sa remarque a été réécrite ailleurs.
 */
function rebase(session: SessionEditorState, lessons: LessonsData, patch: SessionPatch): SessionEditorState | null {
  if (lessons === session.source) return session;
  const targets = relocateTargets(session.source, lessons, session.selection.targets);
  const received = targets && readSessionSelection(lessons, targets);
  if (!received || (patch.remark !== undefined && received.remark !== readSessionSelection(session.source, session.selection.targets)?.remark)) return null;
  return { ...session, source: lessons, selection: { ...session.selection, targets } };
}

/** One transaction for a session; review never writes a partial draft. */
export function useSessionAssignment(options: Options) {
  const latest = useRef(options);
  latest.current = options;
  const [editor, setEditor] = useState<SessionEditorState | null>(null);
  const [review, setReview] = useState<{ date: string; warnings: DateWarning[]; commit: () => void } | null>(null);

  const cancel = useCallback(() => { setEditor(null); setReview(null); }, []);
  const open = useCallback((targets: readonly Indices[], intent: 'date' | 'remark' = 'date') => {
    const { lessonsData, isActive, onOpen } = latest.current;
    if (!isActive()) return;
    const selection = readSessionSelection(lessonsData, targets);
    if (!selection) return;
    setEditor({ selection, intent, source: lessonsData });
    setReview(null);
    onOpen();
  }, []);

  const openAbsenceRemark = useCallback((date: string, initialRemark = '') => {
    const { lessonsData, isActive, onOpen } = latest.current;
    if (!isActive()) return;
    setEditor({
      selection: {
        targets: [],
        date,
        remark: initialRemark,
        mixedDates: false,
        mixedRemarks: false,
      },
      intent: 'remark',
      source: lessonsData,
      absenceDate: date,
    });
    setReview(null);
    onOpen();
  }, []);

  const request = useCallback((session: SessionEditorState, patch: SessionPatch) => {
    const { getDateWarnings, locale } = latest.current;
    setEditor({ ...session, patch });
    const commit = () => {
      const current = latest.current;
      if (!current.isActive()) {
        cancel();
        current.onClose();
        current.onStale();
        return;
      }
      if (session.absenceDate) {
        current.onAbsenceRemark?.(session.absenceDate, patch.remark ?? '');
        cancel();
        current.onSaved();
        current.onClose();
        return;
      }
      const live = rebase(session, current.lessonsData, patch);
      if (!live) {
        setReview(null);
        if (patch.remark !== undefined) {
          setEditor({ ...session, patch, lost: true });
          current.onOpen();
          return;
        }
        cancel();
        current.onClose();
        current.onStale();
        return;
      }
      const effects = current.onActivityRemarks?.(patch, live);
      current.setState(draft => { applySessionEdit(draft, live.selection.targets, patch); }, 'assign-date', effects);
      cancel();
      current.onSaved();
      current.onClose();
    };
    const warnings = !session.absenceDate && patch.date ? [
      ...getDateWarnings(patch.date),
      ...dateOrderWarnings(patch.date, selectionDateOrder(session.source, session.selection.targets), locale),
      ...(latest.current.getSelectionWarnings?.(session.source, session.selection.targets, patch) ?? []),
    ] : [];
    if (warnings.length) {
      setReview({ date: patch.date!, warnings, commit });
      latest.current.onClose();
    } else commit();
  }, [cancel]);

  const apply = useCallback((patch: SessionPatch) => {
    if (editor) request(editor, patch);
  }, [editor, request]);

  const assignDate = useCallback((targets: readonly Indices[], date: string) => {
    const source = latest.current.lessonsData;
    const selection = readSessionSelection(source, targets);
    if (selection) request({ source, selection, intent: 'date' }, { date });
  }, [request]);

  const modify = useCallback(() => {
    setReview(null);
    latest.current.onOpen();
  }, []);
  const confirm = useCallback(() => { if (!review?.warnings.some(warning => warning.blocking)) review?.commit(); }, [review]);
  return { editor, review, open, openAbsenceRemark, apply, assignDate, modify, confirm, cancel };
}
