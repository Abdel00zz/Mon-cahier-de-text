import type { AppLocale, ClassInfo } from '../../types';
import { addDaysISO } from '../../domain/calendar/calendar';
import { sessionsBefore } from '../../domain/calendar/teachingDays';
import type { GuidanceAction } from '../../domain/assistant/classGuidance';
import { notebookWords, searchNotebooks, upcomingAssessments, upcomingBreaks } from '../../domain/assistant/companionFacts';
import { QUERY_FILLER, readQuestion, SPOKEN_WORDS } from '../../domain/assistant/companionIntent';
import { queryWords } from '../../domain/assistant/queryWords';
import { findStudents, studentWords } from '../../domain/assistant/studentFacts';
import { translateLocaleMessage } from '../../i18n/messages';
import { bidiIsolate } from '../../lib/text/textDirection';
import { ANSWER_COPY } from './companionAnswerCopy';
import { companionClassName } from './companionClassName';
import { companionDay } from './companionDay';
import { breakName, periodRows, testName } from './companionPeriodAnswers';
import { progressLine, type AnswerRow, type AnswerSources } from './companionProgress';

/*
 * RÉPONSES DU COMPAGNON — une question courte, des lignes tirées des données de
 * l'enseignant, chacune ouvrant l'endroit dont elle parle. Tout est calculé sur
 * l'appareil : aucune question, aucun contenu ne part vers un service.
 */
const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000);
/** Ces mots disent ce qu'on cherche sur un élève, pas son nom. */
const STUDENT_WORDS = new Set(queryWords('eleve eleves absence absences absent absente note notes cahier oral تلميذ تلميذة غياب نقطة دفتر student pupil absence grade grades'));

/** Un numéro de classe absent ne désigne jamais un autre groupe. */
function classesFor(words: readonly string[], { classes }: AnswerSources, locale: AppLocale): readonly ClassInfo[] {
  if (!words.length) return classes;
  return classes.filter(item => {
    const terms = queryWords(`${item.name} ${companionClassName(item.name, locale)} ${item.subject}`);
    return words.every(word => terms.some(term => term === word || (word.length >= 3 && /^\p{L}+$/u.test(word) && term.startsWith(word))));
  });
}

/** Mots que le compagnon peut reconnaître, du plus au moins probable : ils servent à rattraper une faute de frappe. */
export const knownWords = ({ classes, config, readLessons }: AnswerSources, locale: AppLocale): Iterable<string>[] => [SPOKEN_WORDS,
  classes.flatMap(item => queryWords(`${item.name} ${companionClassName(item.name, locale)} ${item.subject}`)), studentWords(classes, config), notebookWords(classes, readLessons)];

/** Un élève, en une ligne : seulement ce qui a été consigné. */
function studentRows(words: readonly string[], sources: AnswerSources, locale: AppLocale): { exact: AnswerRow[]; partial: AnswerRow[] } {
  const copy = ANSWER_COPY[locale];
  const exact: AnswerRow[] = [], partial: AnswerRow[] = [];
  for (const { classInfo, name, exact: whole, absences, notebook, grade } of findStudents(sources.classes, sources.config, words, sources.today, sources.readLessons)) {
    const facts = [absences.length ? copy.absent(absences.map(date => companionDay(date, locale)).join(', ')) : '',
      notebook ? copy.notebook(translateLocaleMessage(locale, `evaluations.notebook.${notebook.condition}`), companionDay(notebook.date, locale)) : '',
      grade ? copy.grade(bidiIsolate(grade.includes('/') ? grade : `${grade}/20`)) : ''].filter(Boolean);
    (whole ? exact : partial).push({ id: `student:${classInfo.id}:${name}`, kind: 'student', title: name,
      hint: [companionClassName(classInfo.name, locale), ...(facts.length ? facts : [copy.nothingNoted])].join(' · '),
      action: { type: 'open-evaluations', classId: classInfo.id, entry: 'all' } });
  }
  return { exact, partial };
}

export function answerQuestion(query: string, sources: AnswerSources, locale: AppLocale): { checks: boolean; rows: AnswerRow[] } {
  const { calendar, config, today } = sources;
  const { intent, rest, when, counting } = readQuestion(query, today);
  const copy = ANSWER_COPY[locale];
  const targets = intent ? classesFor(rest, sources, locale) : [];
  const rows: AnswerRow[] = [];
  const add = (id: string, title: string, hint: string, action?: GuidanceAction) => rows.push({ id: `answer:${id}`, kind: 'answer', title, hint, ...(action ? { action } : {}) });
  const label = (name: string) => companionClassName(name, locale);
  /** Séances restantes avant une date ; celle d'aujourd'hui compte tant qu'elle n'est pas terminée. */
  const remaining = (classId: string, date: string) => {
    const status = sources.scheduleStatusByClassId?.get(classId);
    return sessionsBefore(classId, !status || status.dayOffset === 0 ? today : addDaysISO(today, 1), date, config, calendar);
  };

  if (intent === 'today' && targets.length && when && (when.period.from !== today || when.period.to !== today)) {
    rows.push(...periodRows(when.period, targets, sources, locale));
  } else if (intent === 'today' && targets.length) {
    const planned = targets.map(item => ({ item, status: sources.scheduleStatusByClassId?.get(item.id) }))
      .filter(({ status }) => status && status.state !== 'none')
      .sort((a, b) => (a.status!.dayOffset ?? 0) - (b.status!.dayOffset ?? 0) || (a.status!.startMin ?? 0) - (b.status!.startMin ?? 0));
    const sameDay = planned.filter(({ status }) => (status!.dayOffset ?? 0) === 0);
    for (const { item, status } of (sameDay.length ? sameDay : planned.slice(0, 3))) {
      const { hint, focusKey } = progressLine(item, sources, locale);
      const tests = status!.date ? upcomingAssessments([item], config, calendar, status!.date).filter(test => test.date === status!.date) : [];
      add(item.id, `${label(item.name)} · ${status!.label}`, [...tests.map(test => testName(test, locale)), hint].join(' · '), { type: 'open-class', classId: item.id, ...(focusKey ? { focusKey } : {}) });
    }
    if (!rows.length) add('no-session', copy.noSession, copy.noSessionHint, { type: 'schedule', classId: targets[0].id });
  } else if (intent === 'progress') {
    for (const item of targets) {
      const { hint, focusKey } = progressLine(item, sources, locale);
      add(item.id, label(item.name), hint, { type: 'open-class', classId: item.id, ...(focusKey ? { focusKey } : {}) });
    }
  } else if (intent === 'assessments' && targets.length) {
    const open = (classId: string): GuidanceAction => ({ type: 'open-evaluations', classId, entry: 'all' });
    const asked = upcomingAssessments(targets, config, calendar, when?.period.from ?? today).filter(item => !when || item.date <= when.period.to);
    for (const item of asked.slice(0, 6)) {
      const before = item.date > today ? remaining(item.classInfo.id, item.date) : undefined;
      add(`${item.classInfo.id}:${item.type}:${item.num}:${item.date}`, `${testName(item, locale)} · ${label(item.classInfo.name)}`,
        [companionDay(item.date, locale), ...(item.date >= today ? [copy.days(daysBetween(today, item.date))] : []), ...(before === undefined ? [] : [copy.before(before)])].join(' · '), open(item.classInfo.id));
    }
    if (!rows.length && when) {
      const { from, to } = when.period;
      add('no-assessment', copy.noAssessmentThen, from === to ? companionDay(from, locale, 'long') : copy.range(companionDay(from, locale), companionDay(to, locale)), open(targets[0].id));
    } else if (!rows.length) add('no-assessment', copy.noAssessment, copy.noAssessmentHint, open(targets[0].id));
  } else if (intent === 'breaks') {
    const all = upcomingBreaks(calendar, config.schoolYearStart, today).map(item => ({ ...item, name: breakName(item.name, locale) }));
    const wanted = rest.length ? all.filter(item => rest.every(word => queryWords(item.name).some(term => term.startsWith(word)))) : [];
    const breaks = wanted.length ? wanted : all;
    const ahead = breaks.filter(item => item.start > today);
    // « Combien de séances avant les vacances ? » : la réponse est un nombre par classe.
    const goal = counting ? ahead.find(item => wanted.length || item.end !== item.start) ?? ahead[0] : undefined;
    const counted = goal ? (targets.length ? targets : sources.classes).flatMap(item => { const count = remaining(item.id, goal.start); return count === undefined ? [] : [{ item, count }]; }) : [];
    if (goal) for (const { item, count } of counted) add(`before:${item.id}`, `${label(item.name)} · ${copy.sessions(count)}`, copy.until(goal.name, companionDay(goal.start, locale)), { type: 'open-class', classId: item.id });
    for (const item of counted.length ? [] : breaks.slice(0, 4)) {
      const span = item.start === item.end ? companionDay(item.start, locale) : copy.range(companionDay(item.start, locale), companionDay(item.end, locale));
      add(`break:${item.start}`, item.name, `${span} · ${item.start <= today ? copy.now : copy.days(daysBetween(today, item.start))}`);
    }
    if (!rows.length) add('no-break', copy.noBreak, copy.noBreakHint);
  }

  // Le même mot peut aussi être un élève ou un contenu : « Salma », « contrôle », « Rolle ».
  const words = intent && !when?.numeric ? rest : queryWords(query).filter(word => !QUERY_FILLER.has(word));
  if (!intent || (rest.length && !rows.length)) {
    const students = studentRows(words.filter(word => !STUDENT_WORDS.has(word)), sources, locale);
    rows.push(...students.exact, ...searchNotebooks(sources.classes, sources.readLessons, words).map(({ classInfo, place, type }): AnswerRow => ({
      id: `content:${classInfo.id}:${place.key}`, kind: 'content', title: place.title,
      hint: [label(classInfo.name), type, place.chapter && bidiIsolate(place.chapter), place.date && companionDay(place.date, locale)].filter(Boolean).join(' · '),
      action: { type: 'open-class', classId: classInfo.id, focusKey: place.key },
    })), ...students.partial);
  }
  return { checks: intent === 'check', rows };
}
