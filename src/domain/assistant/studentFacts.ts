import type { AppConfig, ClassInfo, LessonsData, NotebookCondition } from '../../types';
import { assessmentAbsencesByDate } from '../evaluations/assessmentAbsences';
import { studentIdentityKey } from '../evaluations/studentRoster';
import { queryWords } from './queryWords';

/*
 * UN ÉLÈVE — ce que l'enseignant a déjà consigné à son sujet : absences aux
 * devoirs, dernier état du cahier, dernière note. Lu dans les réglages de
 * l'appareil ; une information absente n'est jamais devinée ni comptée à zéro.
 */
type NamedClass = Pick<ClassInfo, 'id' | 'name'>;
type StudentConfig = Partial<Pick<AppConfig, 'classRosters' | 'assessmentAbsences' | 'assessmentParticipants' | 'pedagogicalEvents' | 'assessmentDates' | 'manualAssessments' | 'removedAssessments'>>;

export interface StudentMatch {
  classInfo: NamedClass;
  name: string;
  /** Chaque mot demandé est un mot entier du nom : la question parle bien de cet élève. */
  exact: boolean;
  absences: string[];
  notebook?: { condition: NotebookCondition; date: string };
  grade?: string;
}

const namesOf = (classId: string, config: StudentConfig): string[] => {
  const byKey = new Map<string, string>();
  const add = (names: readonly string[] | undefined) => { for (const name of names ?? []) if (name.trim() && !byKey.has(studentIdentityKey(name))) byKey.set(studentIdentityKey(name), name.trim()); };
  add(config.classRosters?.[classId]?.names);
  for (const record of Object.values(config.assessmentAbsences?.[classId] ?? {})) add(record?.names);
  for (const record of Object.values(config.assessmentParticipants?.[classId] ?? {})) add(record?.names);
  for (const event of config.pedagogicalEvents?.[classId] ?? []) add(event.students?.names);
  return [...byKey.values()];
};

/** Valeur consignée pour cet élève, quelle que soit la casse du nom enregistré. */
const valueFor = <T,>(values: Readonly<Record<string, T>> | undefined, key: string): T | undefined =>
  values && Object.entries(values).find(([name]) => studentIdentityKey(name) === key)?.[1];

/** Les mots des noms d'élèves, pour rapprocher une faute de frappe. */
export const studentWords = (classes: readonly NamedClass[], config: StudentConfig): string[] =>
  classes.flatMap(item => namesOf(item.id, config)).flatMap(queryWords);

export function findStudents(classes: readonly NamedClass[], config: StudentConfig, words: readonly string[], today: string,
  read?: (classId: string) => LessonsData, limit = 4): StudentMatch[] {
  if (!words.some(word => word.length >= 3) || words.some(word => /\d/.test(word))) return [];
  const matches = classes.flatMap(classInfo => namesOf(classInfo.id, config).flatMap(name => {
    const terms = queryWords(name);
    return words.every(word => terms.some(term => term.startsWith(word))) ? [{ classInfo, name, exact: words.every(word => terms.includes(word)) }] : [];
  })).sort((a, b) => Number(b.exact) - Number(a.exact)).slice(0, limit);

  return matches.map(match => {
    const { id } = match.classInfo;
    const key = studentIdentityKey(match.name);
    let lessons: LessonsData = [];
    try { lessons = read?.(id) ?? []; } catch { /* Cahier illisible : les absences datées ailleurs restent lisibles. */ }
    const absences = [...assessmentAbsencesByDate(config, id, lessons)]
      .filter(([, names]) => names.some(name => studentIdentityKey(name) === key)).map(([date]) => date).sort();
    const notebook = (config.pedagogicalEvents?.[id] ?? [])
      .filter(event => event.type === 'controle_cahiers' && event.date <= today)
      .flatMap(event => { const condition = valueFor(event.students?.notebookConditions, key); return condition ? [{ condition, date: event.date }] : []; })
      .sort((a, b) => b.date.localeCompare(a.date))[0];
    const removed = new Set(config.removedAssessments?.[id] ?? []);
    const grade = Object.entries(config.assessmentParticipants?.[id] ?? {}).filter(([assessment]) => !removed.has(assessment))
      .sort(([, a], [, b]) => b.updatedAt.localeCompare(a.updatedAt))
      .map(([, record]) => valueFor(record.oralGrades, key)?.trim()).find(Boolean);
    return { ...match, absences, ...(notebook ? { notebook } : {}), ...(grade ? { grade } : {}) };
  });
}
