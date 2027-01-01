import type { ClassInfo, DevoirType, LessonsData } from '../../types';
import { TYPE_MAP } from '../../constants/type-keys';
import { getEffectiveSchoolYear, type HolidayCalendar } from '../calendar/calendar';
import { buildClassPlannedAssessments } from '../intelligence/pedagogicalBrainHelpers';
import type { PedagogicalBrainConfig } from '../intelligence/pedagogicalBrainTypes';
import { sessionDateKeys, visibleNotebookRows } from '../evaluations/homeworkPlacement';
import type { LessonRow } from '../notebook/lessonRows';
import { lastDatedContentKey, nextContentKey } from '../notebook/notebookOpening';
import { notebookPlace, rowTitle, type NotebookPlace } from '../notebook/notebookPlace';
import { plainText } from './queryWords';

/*
 * FAITS DU COMPAGNON — ce que le robot sait dire, lu dans les données de
 * l'enseignant et nulle part ailleurs. Chaque fait porte de quoi ouvrir le bon
 * endroit ; aucun n'est rédigé ici (voir companionAnswers). Les lignes lues sont
 * celles que le tableau affiche : le robot ne nomme jamais une ligne invisible.
 */
type NamedClass = Pick<ClassInfo, 'id' | 'name'>;
const HEADINGS = new Set<string>(['chapter', 'section', 'subsection', 'subsubsection']);

export interface ClassProgress { done: number; total: number; last?: NotebookPlace; next?: NotebookPlace }

/** Où en est le cahier : dernier contenu daté, contenu suivant, part du plan déjà datée. */
export function classProgress(lessons: LessonsData): ClassProgress {
  const rows = visibleNotebookRows(lessons);
  const contents = rows.filter(row => row.elementType === 'item' && (row.data as { type?: string }).type !== 'free');
  const place = (key: string | null) => {
    const row = key === null ? undefined : rows.find(item => item.key === key);
    return row && !HEADINGS.has(row.elementType) ? notebookPlace(rows, row) : undefined;
  };
  const last = place(lastDatedContentKey(contents));
  const next = place(nextContentKey(rows));
  return { done: contents.filter(row => Boolean(row.data.date)).length, total: contents.length, ...(last ? { last } : {}), ...(next ? { next } : {}) };
}

/** Ce qui a été fait ce jour-là, dans l'ordre du cahier. */
export const contentsOn = (lessons: LessonsData, date: string): NotebookPlace[] => {
  const rows = visibleNotebookRows(lessons);
  return rows.filter(row => !HEADINGS.has(row.elementType) && sessionDateKeys(row.data.date).includes(date)).map(row => notebookPlace(rows, row));
};

export interface UpcomingAssessment { classInfo: NamedClass; type: DevoirType; num: number; date: string }

/** Devoirs datés à venir, toutes classes confondues, du plus proche au plus lointain. */
export function upcomingAssessments(classes: readonly NamedClass[], config: PedagogicalBrainConfig, calendar: HolidayCalendar, today: string): UpcomingAssessment[] {
  return classes.flatMap(classInfo => buildClassPlannedAssessments(classInfo.id, config, calendar.anneeScolaire.libelle)
    .flatMap(({ type, num, dateISO }) => dateISO && dateISO.slice(0, 10) >= today ? [{ classInfo, type, num, date: dateISO.slice(0, 10) }] : []))
    .sort((a, b) => a.date.localeCompare(b.date));
}

export interface SchoolBreak { name: string; start: string; end: string }

/** Vacances et jours fériés en cours ou à venir avant la fin de l'année scolaire. */
export function upcomingBreaks(calendar: HolidayCalendar, schoolYearStart: string | undefined, today: string): SchoolBreak[] {
  const year = getEffectiveSchoolYear(calendar, schoolYearStart, today);
  return [...calendar.vacances.map(item => ({ name: item.nom, start: item.debut, end: item.fin })),
    ...calendar.joursFeries.map(item => ({ name: item.nom, start: item.date, end: item.date }))]
    .filter(item => item.end >= today && item.start <= year.fin)
    .sort((a, b) => a.start.localeCompare(b.start) || b.end.localeCompare(a.end))
    // Un jour férié pendant des vacances n'est pas une coupure de plus.
    .filter((item, index, all) => !all.slice(0, index).some(other => other.start <= item.start && other.end >= item.end));
}

export interface NotebookMatch { classInfo: NamedClass; place: NotebookPlace; type?: string }
interface IndexedRow { row: LessonRow; title: string; body: string }
const index = new WeakMap<LessonsData, IndexedRow[]>();

function indexNotebook(lessons: LessonsData): IndexedRow[] {
  const cached = index.get(lessons);
  if (cached) return cached;
  const entries = visibleNotebookRows(lessons).map(row => {
    const node = row.data as unknown as Record<string, unknown>;
    const type = typeof node.type === 'string' ? TYPE_MAP[node.type.toLowerCase()] ?? '' : '';
    return { row, title: plainText(`${type} ${rowTitle(row, 400)}`),
      body: plainText([node.description, node.content, node.remark].filter(value => typeof value === 'string').join(' ')) };
  });
  index.set(lessons, entries);
  return entries;
}

/** Cherche un contenu dans tous les cahiers : chaque mot doit s'y trouver, le titre compte plus que le texte. */
export function searchNotebooks(classes: readonly NamedClass[], read: ((classId: string) => LessonsData) | undefined, words: readonly string[], limit = 5): NotebookMatch[] {
  if (!read || !words.some(word => word.length >= 3)) return [];
  const found: (NotebookMatch & { score: number })[] = [];
  for (const classInfo of classes) {
    let lessons: LessonsData;
    // Un cahier illisible est déjà signalé par le diagnostic : la recherche continue dans les autres.
    try { lessons = read(classInfo.id); } catch { continue; }
    const rows = visibleNotebookRows(lessons);
    const matches = indexNotebook(lessons).flatMap(({ row, title, body }) => {
      let score = 0;
      for (const word of words) {
        if (` ${title}`.includes(` ${word}`)) score += 3;
        else if (word.length >= 3 && ` ${body}`.includes(` ${word}`)) score += 1;
        else return [];
      }
      return [{ row, score }];
    }).sort((a, b) => b.score - a.score || a.row.position - b.row.position).slice(0, limit);
    for (const { row, score } of matches) {
      const type = (row.data as { type?: string }).type;
      found.push({ classInfo, place: notebookPlace(rows, row), score, ...(row.elementType === 'item' && type ? { type } : {}) });
    }
  }
  return found.sort((a, b) => b.score - a.score).slice(0, limit).map(({ score: _score, ...match }) => match);
}

/** Les mots des cahiers, pour rapprocher une faute de frappe d'un titre réel. */
export function notebookWords(classes: readonly NamedClass[], read: ((classId: string) => LessonsData) | undefined): Set<string> {
  const found = new Set<string>();
  for (const { id } of classes) {
    try { for (const { title } of read ? indexNotebook(read(id)) : []) for (const word of title.split(' ')) found.add(word); } catch { /* Cahier illisible : déjà signalé. */ }
  }
  return found;
}
