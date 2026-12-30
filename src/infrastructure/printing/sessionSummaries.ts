import type { LessonsData } from '../../types';
import type { AbsenceSession } from '../../domain/notebook/absenceSessions';
import { visibleNotebookRows } from '../../domain/evaluations/homeworkPlacement';
import { rowTitle } from '../../domain/notebook/notebookPlace';
import { printDateKey } from './printMeta';

/** Ce que contient une séance, dit en quelques mots avant de l'imprimer. */
export interface SessionSummary {
  /** Premiers intitulés, contenus d'abord. */
  titles: string[];
  /** Lignes de la séance que `titles` ne nomme pas. */
  more: number;
}

const SHOWN = 2;
const TITLE_MAX = 48;

/**
 * Contenu de chaque séance, lu sur les lignes qui portent sa date : les mêmes,
 * exactement, que celles du tirage (`createPrintSelection`). L'enseignant coche
 * donc un contenu, pas seulement un jour.
 */
export function sessionSummaries(lessons: LessonsData, absences: readonly AbsenceSession[] = []): Record<string, SessionSummary> {
  const sessions = new Map<string, { contents: string[]; headings: string[]; total: number }>();
  const at = (date: string) => {
    const session = sessions.get(date) ?? { contents: [], headings: [], total: 0 };
    sessions.set(date, session);
    return session;
  };
  for (const row of visibleNotebookRows(lessons)) {
    const date = printDateKey(row.data.date);
    if (!date) continue;
    const session = at(date);
    session.total += 1;
    const title = rowTitle(row, TITLE_MAX);
    if (title) (row.elementType === 'item' ? session.contents : session.headings).push(title);
  }
  for (const { date, reasons } of absences) {
    const session = at(date);
    session.total += 1;
    if (reasons.length) session.contents.push(reasons.join(', '));
  }
  return Object.fromEntries([...sessions].map(([date, { contents, headings, total }]) => {
    const titles = [...contents, ...headings].slice(0, SHOWN);
    return [date, { titles, more: total - titles.length }];
  }));
}
