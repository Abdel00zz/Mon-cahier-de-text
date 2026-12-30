import type { LessonsData } from '../../types';
import { splitMathText } from '../../lib/text/math';
import { stripHighlights } from '../../lib/text/highlightMarkers';
import { sessionDateKeys, visibleNotebookRows } from '../evaluations/homeworkPlacement';
import type { LessonRow } from './lessonRows';

/** Un endroit du cahier, dit comme le professeur le reconnaît, et la clé de sa ligne pour y aller. */
export interface NotebookPlace {
  key: string;
  title: string;
  chapter?: string;
  date?: string;
  /** Contenu daté juste avant, dans le même chapitre : ce que l'ordre des dates contredit. */
  previousDate?: string;
}

const SYMBOLS: Record<string, string> = { infty: '∞', le: '≤', leq: '≤', ge: '≥', geq: '≥', ne: '≠', neq: '≠', to: '→', in: '∈',
  times: '×', cdot: '·', pm: '±', alpha: 'α', beta: 'β', theta: 'θ', lambda: 'λ', pi: 'π', Delta: 'Δ', sum: '∑', int: '∫' };

/** Une formule ne se dessine pas dans un message : `$\sqrt{x}$` se lit « √x ». */
const plainMath = (tex: string): string => tex
  .replace(/\\d?frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, '$1/$2')
  .replace(/\\sqrt\s*\{([^{}]*)\}/g, '√$1')
  .replace(/\\([a-zA-Z]+)\s?/g, (_, name: string) => SYMBOLS[name] ?? '')
  .replace(/[{}\\]/g, '');

export function plainTitle(value: unknown, max = 60): string {
  if (typeof value !== 'string') return '';
  const text = splitMathText(stripHighlights(value)).map(part => part.math ? plainMath(part.text.replace(/^\$+|\$+$/g, '')) : part.text).join('')
    .replace(/\s+/g, ' ').trim();
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

/** « lessons[0] › sections[1] › items[2] › description » → clé de ligne « 0|1|||2 ». */
export function notebookPathKey(path: string): string | undefined {
  const at = (name: string) => new RegExp(`(?:^|› )${name}\\[(\\d+)\\]`).exec(path)?.[1];
  const chapter = at('lessons');
  if (chapter === undefined) return undefined;
  return [chapter, at('sections'), at('subsections'), at('subsubsections'), at('items')].map(index => index ?? '').join('|');
}

const dayOf = (row: LessonRow): string | undefined => {
  const { date } = row.data;
  return typeof date === 'string' ? sessionDateKeys(date)[0] : undefined;
};

export function rowTitle(row: LessonRow, max?: number): string {
  const node = row.data as unknown as Record<string, unknown>;
  return plainTitle(node.title, max) || plainTitle(node.name, max) || plainTitle(node.description, max) || plainTitle(node.content, max);
}

/** `rows` : les lignes affichées. Leur rang peut différer de `position`, comptée sur le cahier entier. */
export function notebookPlace(rows: readonly LessonRow[], row: LessonRow): NotebookPlace {
  const chapter = row.ancestorKeys.length ? rows.find(item => item.key === row.ancestorKeys[0]) : undefined;
  const chapterTitle = chapter && rowTitle(chapter, 40);
  const date = dayOf(row);
  let previousDate: string | undefined;
  for (let i = rows.indexOf(row) - 1; i >= 0 && !previousDate && rows[i].indices.chapterIndex === row.indices.chapterIndex; i -= 1) {
    if (rows[i].elementType === 'item') previousDate = dayOf(rows[i]);
  }
  return { key: row.key, title: rowTitle(row), ...(chapterTitle ? { chapter: chapterTitle } : {}),
    ...(date ? { date } : {}), ...(previousDate ? { previousDate } : {}) };
}

/** Endroit désigné par un diagnostic : son chemin technique, ou la date de la séance en cause. */
export function locateFinding(lessons: LessonsData, finding: { path?: string; date?: string }): NotebookPlace | undefined {
  const rows = visibleNotebookRows(lessons);
  const key = finding.path ? notebookPathKey(finding.path) : undefined;
  const row = key !== undefined ? rows.find(item => item.key === key)
    : finding.date ? rows.find(item => item.elementType === 'item' && typeof item.data.date === 'string'
      && sessionDateKeys(item.data.date).includes(finding.date!)) : undefined;
  return row && notebookPlace(rows, row);
}
