import type { LessonRow } from './lessonRows';
import { parseDateInput } from './dataUtils';

const HEADINGS = new Set<string>(['chapter', 'section', 'subsection', 'subsubsection']);

const isDated = ({ data: { date } }: LessonRow): boolean =>
  typeof date === 'string' && Boolean(parseDateInput(date.trim()));
const isHeading = (row: LessonRow): boolean => HEADINGS.has(row.elementType);
/** Un devoir se planifie des semaines à l'avance : sa date ne dit rien de
 *  l'avancement du cours, contrairement à celle d'un contenu ou d'un titre. */
const marksProgress = (row: LessonRow): boolean =>
  (row.elementType === 'item' || isHeading(row)) && isDated(row);

const lastIndex = (rows: readonly LessonRow[], matches: (row: LessonRow) => boolean): number => {
  let index = rows.length - 1;
  while (index >= 0 && !matches(rows[index])) index -= 1;
  return index;
};

/** Dernière ligne datée, dans l'ordre du cahier. */
export function lastDatedContentKey(rows: readonly LessonRow[]): string | null {
  return rows[lastIndex(rows, isDated)]?.key ?? null;
}

/** Premier contenu à traiter : celui qui suit la dernière séance faite. Les
 * dates du cahier sont la seule mémoire de l'avancement, sur tous les
 * appareils ; un curseur séparé deviendrait faux après une modification. */
export function nextContentKey(rows: readonly LessonRow[]): string | null {
  const progress = lastIndex(rows, marksProgress);
  return rows.find((row, index) => index > progress && !isHeading(row) && !isDated(row))?.key ?? null;
}

/** Ligne rejointe à l'ouverture d'une classe : la suite du cours, ou la
 * dernière séance quand tout est daté. Un cours non commencé reste en haut. */
export function openingContentKey(rows: readonly LessonRow[]): string | null {
  if (!rows.some(marksProgress)) return null;
  return nextContentKey(rows) ?? lastDatedContentKey(rows);
}
