import { useCallback, useEffect, useImperativeHandle, useRef, useState, type RefObject } from 'react';
import { dequal } from 'dequal';
import type { ClassRoster, HomeworkOutcome, NotebookCondition, OralOutcome } from '@/types';
import { useAutosave, type AutosaveStatus } from '@/hooks/useAutosave';
import { retainNotebookConditions } from '@/domain/evaluations/notebookConditions';
import { retainHomeworkOutcomes } from '@/domain/evaluations/homeworkSubmissions';
import { namesWithRoster, normalizeStudentNames, retainOralGrades, retainOralOutcomes } from '@/domain/evaluations/studentRoster';

export type ReviewCondition = NotebookCondition | OralOutcome | HomeworkOutcome;
export type ReviewMode = 'notebook' | 'oral' | 'homework';

/** Ce qui part à l'écriture. Un suivi absent veut dire « non demandé », jamais « à effacer ». */
export interface StudentReviewDraft {
  names: string[];
  notebookConditions?: Record<string, NotebookCondition>;
  oralOutcomes?: Record<string, OralOutcome>;
  oralGrades?: Record<string, string>;
  homeworkOutcomes?: Record<string, HomeworkOutcome>;
}
/** L'enregistrement tel qu'il est stocké, quel que soit le suivi. */
export interface StudentReviewRecord extends StudentReviewDraft {
  updatedAt: string;
  cleared?: boolean;
}
export interface StudentReviewState {
  names: string[];
  conditions: Record<string, ReviewCondition>;
  grades: Record<string, string>;
}
/** Prise de la fenêtre sur la saisie : écrire avant de fermer, ou renoncer. */
export interface StudentReviewHandle {
  flush: () => boolean;
  drop: () => void;
  /** Nombre d'élèves écrits depuis l'ouverture ; `null` si rien n'a changé. */
  savedCount: () => number | null;
}
export interface StudentReviewSession {
  handle: RefObject<StudentReviewHandle | null>;
  onStatus: (status: AutosaveStatus) => void;
}

export const retainReview = (mode: ReviewMode, names: readonly string[], values: Record<string, ReviewCondition> = {}): Record<string, ReviewCondition> =>
  mode === 'oral' ? retainOralOutcomes(names, values as Record<string, OralOutcome>)
    : mode === 'homework' ? retainHomeworkOutcomes(names, values as Record<string, HomeworkOutcome>)
      : retainNotebookConditions([...names], values as Record<string, NotebookCondition>);

/** Même constat, quel que soit l'ordre dans lequel les élèves ont été cochés. */
const sameReview = (mode: ReviewMode, a: StudentReviewState, b: StudentReviewState): boolean =>
  dequal([...a.names].sort(), [...b.names].sort())
  && dequal(retainReview(mode, a.names, a.conditions), retainReview(mode, b.names, b.conditions))
  && dequal(retainOralGrades(a.names, a.grades), retainOralGrades(b.names, b.grades));

const draftOf = (mode: ReviewMode, tracked: boolean, { names, conditions, grades }: StudentReviewState): StudentReviewDraft => {
  if (!tracked) return { names };
  const kept = retainReview(mode, names, conditions);
  if (mode === 'oral') return { names, oralOutcomes: kept as Record<string, OralOutcome>, oralGrades: retainOralGrades(names, grades) };
  if (mode === 'homework') return { names, homeworkOutcomes: kept as Record<string, HomeworkOutcome> };
  return { names, notebookConditions: kept as Record<string, NotebookCondition> };
};

interface StudentReviewOptions {
  mode: ReviewMode;
  tracked: boolean;
  /** `true` : la liste de la classe préremplit la saisie. */
  prefill: boolean;
  record?: StudentReviewRecord;
  roster?: ClassRoster;
  onSave: (draft: StudentReviewDraft) => boolean | void;
  onRestore: (record: StudentReviewRecord | undefined) => boolean | void;
  session?: StudentReviewSession;
}

/**
 * La saisie d'une liste d'élèves, enregistrée à chaque geste. Le préremplissage n'est
 * pas un changement ; revenir à l'état d'ouverture rend l'enregistrement d'ouverture.
 */
export function useStudentReview({ mode, tracked, prefill, record, roster, onSave, onRestore, session }: StudentReviewOptions) {
  const [openingRecord] = useState(() => record && !record.cleared ? record : undefined);
  const [state, setState] = useState<StudentReviewState>(() => {
    const names = openingRecord?.names ?? [];
    const conditions = !tracked ? undefined : mode === 'oral' ? openingRecord?.oralOutcomes
      : mode === 'homework' ? openingRecord?.homeworkOutcomes : openingRecord?.notebookConditions;
    return {
      names: prefill ? namesWithRoster(names, roster) : normalizeStudentNames(names),
      conditions: retainReview(mode, names, conditions),
      grades: tracked && mode === 'oral' ? retainOralGrades(names, openingRecord?.oralGrades) : {},
    };
  });
  const opening = useRef(state);
  const latest = useRef(state);
  const written = useRef<number | null>(null);
  const touched = useRef(false);
  const validated = useRef(false);
  const [confirmed, setConfirmed] = useState(Boolean(openingRecord));

  const autosave = useAutosave<{ state: StudentReviewState; explicit: boolean }>(next => {
    const back = sameReview(mode, next.state, opening.current) && !next.explicit;
    if (back && !touched.current) return true;
    const saved = back ? onRestore(openingRecord) : onSave(draftOf(mode, tracked, next.state));
    if (saved === false) return false;
    touched.current = !back;
    written.current = back ? null : next.state.names.length;
    return true;
  });
  const { schedule, flush, drop, status } = autosave;

  /** `explicit` : l'enseignant valide la liste telle quelle (« Aucun absent », « Tous présents »). */
  const commit = useCallback((next: StudentReviewState, explicit = false) => {
    latest.current = next;
    validated.current = explicit;
    setState(next);
    setConfirmed(explicit || Boolean(openingRecord) || !sameReview(mode, next, opening.current));
    schedule({ state: next, explicit });
  }, [mode, openingRecord, schedule]);
  const update = useCallback((patch: Partial<StudentReviewState>) => commit({ ...latest.current, ...patch }), [commit]);

  const receivedRoster = useRef(new Set(roster?.names.map(name => name.toLowerCase()) ?? []));
  useEffect(() => {
    const added = roster?.names.filter(name => !receivedRoster.current.has(name.toLowerCase())) ?? [];
    receivedRoster.current = new Set(roster?.names.map(name => name.toLowerCase()) ?? []);
    if (!prefill || !roster || !added.length) return;
    // A publication received while editing adds newcomers without replacing the draft or its observations.
    const grow = (value: StudentReviewState) => ({ ...value, names: namesWithRoster(value.names, { ...roster, names: added }) });
    opening.current = grow(opening.current);
    const next = grow(latest.current);
    if (touched.current) { commit(next, validated.current); return; }
    latest.current = next;
    setState(next);
  }, [roster, prefill, commit]);

  const onStatus = session?.onStatus;
  useEffect(() => { onStatus?.(status); }, [onStatus, status]);
  useImperativeHandle(session?.handle, () => ({ flush, drop, savedCount: () => written.current }), [flush, drop]);

  return {
    ...state, status, flush, confirmed, commit, update,
    changed: !sameReview(mode, state, opening.current) || (confirmed && !openingRecord),
    revert: () => commit(opening.current),
  };
}
