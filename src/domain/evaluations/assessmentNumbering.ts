import type { LessonsData } from '../../types';
import { walkNotebook } from '../notebook/notebookTraversal';
import { schoolYearLabelFromDate } from '../calendar/calendar.js';
import { extractDateRange } from './dateRange';
import { semesterFromIsoDate } from './evaluationIdentity';

/**
 * Numéro proposé pour une nouvelle épreuve posée dans le cahier.
 *
 * Le plan ministériel numérote les devoirs PAR SEMESTRE (contrôles 1 à 3 au
 * S1, puis de nouveau 1 à 3 au S2) et l'identité annuelle en dépend
 * (`2026-2027:s2-controle1`). Compter toutes les occurrences du cahier
 * proposait « Devoir surveillé 4 » au premier devoir du S2, puis le reliait au
 * mauvais devoir du plan. Les autres natures (diagnostic, examen blanc,
 * olympiade, colle…) gardent une numérotation annuelle.
 */
const PER_SEMESTER = new Set(['controle_continu', 'controle_court', 'controle_global', 'oral', 'correction_controle_continu']);

const periodOf = (dateISO: string, perSemester: boolean): string =>
  `${schoolYearLabelFromDate(dateISO)}${perSemester ? `:s${semesterFromIsoDate(dateISO)}` : ''}`;

/**
 * @param referenceDate date ISO de l'épreuve (saisie, séance d'ancrage ou jour même).
 * Une épreuve sans date compte dans la période de référence : on ne propose
 * jamais deux fois le même numéro faute de date.
 */
export function nextAssessmentNumber(lessons: LessonsData, type: string, referenceDate: string): number {
  const perSemester = PER_SEMESTER.has(type);
  const reference = /^\d{4}-\d{2}-\d{2}$/.test(referenceDate) ? periodOf(referenceDate, perSemester) : null;
  let count = 0;
  walkNotebook(lessons, {
    onNode: ({ node }) => {
      if (node.type !== type) return;
      const date = extractDateRange(typeof node.date === 'string' ? node.date : undefined).startDate;
      if (!reference || !date || periodOf(date, perSemester) === reference) count += 1;
    },
  });
  return count + 1;
}
