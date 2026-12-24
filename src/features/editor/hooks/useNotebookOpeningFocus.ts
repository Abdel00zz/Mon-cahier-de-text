import { useEffect, useRef, type Dispatch, type SetStateAction } from 'react';
import { toast } from 'sonner';
import type { LessonRow } from '@/domain/notebook/lessonRows';
import { openingContentKey } from '@/domain/notebook/notebookOpening';
import { takeNotebookTarget } from '@/state/notebookTarget';

/** One placement per mounted editor, after its table is ready. A new card
 * opening mounts another editor; an edit or settings overlay does not.
 * A line requested by the companion comes first, with its explanation. */
export function useNotebookOpeningFocus(classId: string, rows: readonly LessonRow[], ready: boolean,
  setFocusKey: Dispatch<SetStateAction<string | null>>) {
  const placed = useRef<string | null>(null);
  const clearTimer = useRef<number | null>(null);
  useEffect(() => {
    if (!ready || placed.current === classId) return;
    placed.current = classId;
    const requested = takeNotebookTarget(classId);
    const target = requested && rows.some(row => row.key === requested.key) ? requested : null;
    const key = target?.key ?? openingContentKey(rows);
    if (!key) return;
    setFocusKey(key);
    if (target?.note) toast(target.note, { duration: 10_000 });
    clearTimer.current = window.setTimeout(() => {
      clearTimer.current = null;
      setFocusKey(current => current === key ? null : current);
    }, target ? 2400 : 1200);
  }, [classId, rows, ready, setFocusKey]);
  useEffect(() => () => {
    if (clearTimer.current !== null) window.clearTimeout(clearTimer.current);
  }, []);
}
