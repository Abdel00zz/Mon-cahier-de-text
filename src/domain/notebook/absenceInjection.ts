import { addDaysIso } from './dataUtils.js';
import type { TimetableClockPolicy, TimetableEntry } from '../../types';
import { getDaySessionBlocks } from '../calendar/timetable.js';
import { FREE_TYPE } from './freeLineType.js';

/*
 * Absence justifiée → cahier : une ligne « certificat de maladie » naît dans le
 * cahier de chaque classe dont l'emploi du temps prévoit une séance pendant
 * l'absence, **à chaque date de séance**, à sa place CHRONOLOGIQUE (juste après
 * le dernier contenu daté au plus tard à cette date). Un cahier sans aucune date
 * reçoit la ligne à sa fin.
 *
 * La date vit dans le champ `date` du contenu — donc dans la CELLULE DATE du
 * tableau, comme toute séance — jamais dans le texte : le certificat partage
 * ainsi la date de la séance manquée et la fusion par date le fait apparaître
 * dans la MÊME ligne que les contenus de ce jour.
 *
 * La réinjection est idempotente : une ligne de même nature, même date et même
 * intitulé n'est jamais ajoutée deux fois.
 */

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
/** Borne de sécurité : un certificat couvre des jours, pas une année entière. */
const MAX_RANGE_DAYS = 120;
const DAY_MS = 86_400_000;

/** Bornes d'une absence telles que saisies dans les Réglages. */
export interface AbsenceRange {
  debut: string;
  fin?: string;
}

/** Vue structurelle minimale : on ne touche qu'aux dates et aux listes d'enfants. */
interface NotebookNode {
  type?: string;
  title?: string;
  description?: string;
  date?: string;
  items?: NotebookNode[];
  sections?: NotebookNode[];
  subsections?: NotebookNode[];
  subsubsections?: NotebookNode[];
}

const isIsoDate = (value: unknown): value is string => typeof value === 'string' && ISO_DATE.test(value);

/** Dates ISO couvertes par l'absence (une seule si `fin` est absente ou antérieure). */
export const absenceDates = (period: AbsenceRange): string[] => {
  if (!isIsoDate(period.debut)) return [];
  const fin = isIsoDate(period.fin) && period.fin >= period.debut ? period.fin : period.debut;
  const dates: string[] = [];
  for (let time = Date.parse(`${period.debut}T12:00:00Z`); time <= Date.parse(`${fin}T12:00:00Z`) && dates.length < MAX_RANGE_DAYS; time += DAY_MS) {
    dates.push(new Date(time).toISOString().slice(0, 10));
  }
  return dates;
};

/**
 * Les séances réellement prévues pendant l'absence : une entrée par classe,
 * avec SES dates de séance.
 *
 * On ne renvoie pas des jours de calendrier mais des JOURS DE SÉANCE : la ligne
 * posée dans le cahier doit porter une vraie date, celle du créneau — c'est la
 * cellule « date » du tableau qui l'affiche, jamais le texte du contenu. Une
 * absence de deux jours dont un seul tombe un jour de cours ne pose donc
 * qu'une ligne.
 */
export const classSessionsDuring = (
  timetable: TimetableEntry[] | undefined,
  clock: TimetableClockPolicy | undefined,
  period: AbsenceRange,
  classIds: string[],
): Array<{ classId: string; dates: string[] }> => {
  const known = new Set(classIds);
  const byClass = new Map<string, string[]>();
  for (const date of absenceDates(period)) {
    const weekday = new Date(`${date}T12:00:00Z`).getUTCDay();
    for (const block of getDaySessionBlocks(timetable, weekday, clock)) {
      if (!known.has(block.classId)) continue;
      const dates = byClass.get(block.classId) ?? [];
      // Deux créneaux le même jour : une seule ligne pour cette date.
      if (!dates.includes(date)) dates.push(date);
      byClass.set(block.classId, dates);
    }
  }
  return [...byClass].map(([classId, dates]) => ({ classId, dates }));
};

/**
 * Les dates qu'un cahier atteste DÉJÀ : chaque contenu daté est une séance
 * réellement consignée.
 *
 * Indispensable, car l'emploi du temps n'est pas toujours rempli (ou pas encore
 * synchronisé sur l'appareil) : sans cette seconde source, une absence ne posait
 * aucune ligne alors que le cahier portait bel et bien des séances à ces dates —
 * c'est l'écart constaté en production (« le certificat ne s'affiche pas »).
 * C'est donc l'UNION des deux qui décide : jour de séance prévu, OU séance déjà
 * datée dans le cahier.
 */
export const notebookSessionDates = (lessonsData: unknown): string[] => {
  if (!Array.isArray(lessonsData)) return [];
  const found = new Set<string>();
  const visit = (list: NotebookNode[]) => {
    for (const node of list) {
      const date = addDaysIso(node.date, 0);
      if (isIsoDate(date)) found.add(date);
      childLists(node).forEach(visit);
    }
  };
  visit(lessonsData as NotebookNode[]);
  return [...found].sort();
};

/**
 * Les VRAIES listes d'enfants d'un nœud — jamais des copies : l'insertion
 * chronologique doit modifier le tableau de l'arbre, pas un tableau jetable.
 */
const childLists = (node: NotebookNode): NotebookNode[][] =>
  [node.items, node.sections, node.subsections, node.subsubsections].filter((list): list is NotebookNode[] => Array.isArray(list));

/** Dernière ligne datée au plus tard à `date`, en ordre de lecture (items puis sections). */
const chronologicalAnchor = (rows: NotebookNode[], date: string): { list: NotebookNode[]; index: number } | null => {
  let best: { list: NotebookNode[]; index: number } | null = null;
  let bestDate = '';
  const visit = (list: NotebookNode[]) => {
    list.forEach((node, index) => {
      const value = isIsoDate(node.date) ? node.date : '';
      if (value && value <= date && value >= bestDate) {
        best = { list, index };
        bestDate = value;
      }
      childLists(node).forEach(visit);
    });
  };
  visit(rows);
  return best;
};

const holdsAnyDate = (rows: NotebookNode[]): boolean =>
  rows.some(node => isIsoDate(node.date) || childLists(node).some(holdsAnyDate));

const alreadyPresent = (rows: NotebookNode[], date: string, title: string): boolean =>
  rows.some(node => (node.type === FREE_TYPE && node.date === date && node.title === title)
    || childLists(node).some(list => alreadyPresent(list, date, title)));

export interface AbsenceLine {
  date: string;
  title: string;
  /** Ce qui s'est passé, jamais QUAND : la date est portée par le champ `date`. */
  description?: string;
  /** Identité locale de la ligne, comme toute ligne libre créée à la main. */
  id: string;
}

/**
 * Insère la ligne libre datée à sa place chronologique.
 * Renvoie `null` quand elle est déjà là : l'appelant n'écrit alors aucun cahier.
 */
export const injectAbsenceLine = (lessonsData: unknown, line: AbsenceLine): NotebookNode[] | null => {
  if (!Array.isArray(lessonsData) || !isIsoDate(line.date)) return null;
  const rows = lessonsData as NotebookNode[];
  if (alreadyPresent(rows, line.date, line.title)) return null;
  const next = structuredClone(rows);
  const node: NotebookNode = { type: FREE_TYPE, title: line.title, description: line.description ?? '', date: line.date, _tempId: line.id } as NotebookNode;
  const anchor = chronologicalAnchor(next, line.date);
  if (anchor) anchor.list.splice(anchor.index + 1, 0, node);
  else if (holdsAnyDate(next)) next.unshift(node);
  else next.push(node);
  return next;
};
