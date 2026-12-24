import type { AppLocale, ClassInfo, DevoirType, LessonsData } from '../../types';
import type { SessionScheduleStatus } from '../../domain/calendar/sessionScheduleStatus';
import type { HolidayCalendar } from '../../domain/calendar/calendar';
import type { GuidanceAction, GuidanceConfig } from '../../domain/assistant/classGuidance';
import { classProgress, searchNotebooks, upcomingAssessments, upcomingBreaks } from '../../domain/assistant/companionFacts';
import { readQuestion } from '../../domain/assistant/companionIntent';
import { queryWords } from '../../domain/assistant/queryWords';
import type { ProgressionForecast } from '../../domain/intelligence/progressionForecast';
import type { NotebookPlace } from '../../domain/notebook/notebookPlace';
import { bidiIsolate } from '../../lib/text/textDirection';
import { companionClassName } from './companionClassName';
import { companionDay } from './companionDay';

/*
 * RÉPONSES DU COMPAGNON — une question courte, des lignes tirées des données de
 * l'enseignant, chacune ouvrant l'endroit dont elle parle. Tout est calculé sur
 * l'appareil : aucune question, aucun contenu ne part vers un service.
 */
export interface AnswerSources {
  classes: readonly ClassInfo[];
  config: GuidanceConfig;
  calendar: HolidayCalendar;
  today: string;
  readLessons?: (classId: string) => LessonsData;
  scheduleStatusByClassId?: ReadonlyMap<string, SessionScheduleStatus>;
  forecasts?: readonly ProgressionForecast[];
}
export interface AnswerRow { id: string; kind: 'answer' | 'content'; title: string; hint: string; action?: GuidanceAction }

type Kinds = Record<DevoirType, string>;
const KINDS: Record<AppLocale, Kinds> = {
  fr: { controle: 'Contrôle', controle_court: 'Contrôle court', controle_global: 'Contrôle global', oral: 'Oral', maison: 'Devoir maison', colle: 'Colle' },
  ar: { controle: 'فرض محروس', controle_court: 'فرض قصير', controle_global: 'فرض شامل', oral: 'تقويم شفهي', maison: 'فرض منزلي', colle: 'حصة شفوية' },
  en: { controle: 'Test', controle_court: 'Short test', controle_global: 'Global test', oral: 'Oral', maison: 'Homework', colle: 'Oral session' },
};
const COPY = {
  fr: {
    next: (t: string) => `Ensuite : ${t}`, first: (t: string) => `Pour commencer : ${t}`,
    last: (t: string, d?: string) => `Dernier contenu daté : ${t}${d ? ` (${d})` : ''}`,
    dated: (n: string) => `${n} daté`, allDated: 'Tout le cahier est daté', empty: 'Le cahier est encore vide.', unreadable: 'Ce cahier n’a pas pu être lu.',
    finish: (d: string) => `fin prévue le ${d}`, short: (n: string) => `il manquerait ${n} séances`,
    noSession: 'Aucune séance prévue', noSessionHint: 'Complétez l’emploi du temps pour voir vos prochaines séances.',
    noAssessment: 'Aucun devoir daté à venir', noAssessmentHint: 'Donnez une date à vos devoirs dans Évaluations : ils apparaîtront ici.',
    noBreak: 'Aucune coupure à venir', noBreakHint: 'Il ne reste ni vacances ni jour férié avant la fin de l’année scolaire.',
    range: (a: string, b: string) => `Du ${a} au ${b}`, days: (n: number) => n === 0 ? 'aujourd’hui' : n === 1 ? 'demain' : `dans ${n} jours`, now: 'en ce moment',
  },
  ar: {
    next: (t: string) => `التالي: ${t}`, first: (t: string) => `للبداية: ${t}`,
    last: (t: string, d?: string) => `آخر محتوى مؤرخ: ${t}${d ? ` (${d})` : ''}`,
    dated: (n: string) => `${n} مؤرخ`, allDated: 'كل محتويات الدفتر مؤرخة', empty: 'الدفتر ما زال فارغاً.', unreadable: 'تعذّرت قراءة هذا الدفتر.',
    finish: (d: string) => `النهاية المتوقعة: ${d}`, short: (n: string) => `حصص ناقصة: ${n}`,
    noSession: 'لا توجد حصة مبرمجة', noSessionHint: 'أكمل استعمال الزمن لتظهر حصصك القادمة.',
    noAssessment: 'لا يوجد فرض مؤرخ قادم', noAssessmentHint: 'حدّد تواريخ فروضك في التقويمات لتظهر هنا.',
    noBreak: 'لا توجد عطلة قادمة', noBreakHint: 'لم تبقَ عطلة قبل نهاية السنة الدراسية.',
    range: (a: string, b: string) => `من ${a} إلى ${b}`, days: (n: number) => n === 0 ? 'اليوم' : n === 1 ? 'غداً' : `عدد الأيام المتبقية: ${n}`, now: 'الآن',
  },
  en: {
    next: (t: string) => `Next: ${t}`, first: (t: string) => `To start: ${t}`,
    last: (t: string, d?: string) => `Last dated item: ${t}${d ? ` (${d})` : ''}`,
    dated: (n: string) => `${n} dated`, allDated: 'The whole notebook is dated', empty: 'The notebook is still empty.', unreadable: 'This notebook could not be read.',
    finish: (d: string) => `expected to finish on ${d}`, short: (n: string) => `${n} sessions short`,
    noSession: 'No session planned', noSessionHint: 'Complete the timetable to see your next sessions.',
    noAssessment: 'No dated test coming up', noAssessmentHint: 'Give your tests a date in Assessments: they will show up here.',
    noBreak: 'No break coming up', noBreakHint: 'There is no holiday left before the end of the school year.',
    range: (a: string, b: string) => `From ${a} to ${b}`, days: (n: number) => n === 0 ? 'today' : n === 1 ? 'tomorrow' : `in ${n} days`, now: 'right now',
  },
} as const;

/** Questions proposées d'un toucher : leur texte est la question, l'enseignant voit donc ce qu'il peut écrire. */
export const QUICK_QUESTIONS: Record<AppLocale, readonly string[]> = {
  fr: ['Aujourd’hui', 'Où j’en suis', 'Prochains devoirs', 'Vacances'],
  ar: ['اليوم', 'أين وصلت', 'الفروض القادمة', 'العطل'],
  en: ['Today', 'How far am I', 'Next tests', 'Holidays'],
};

const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000);
const named = (place: NotebookPlace, locale: AppLocale) => locale === 'fr' ? `« ${bidiIsolate(place.title)} »` : locale === 'ar' ? `«${bidiIsolate(place.title)}»` : `“${bidiIsolate(place.title)}”`;

/** Un numéro de classe absent ne désigne jamais un autre groupe. */
function classesFor(words: readonly string[], { classes }: AnswerSources, locale: AppLocale): readonly ClassInfo[] {
  if (!words.length) return classes;
  return classes.filter(item => {
    const terms = queryWords(`${item.name} ${companionClassName(item.name, locale)} ${item.subject}`);
    return words.every(word => terms.some(term => term === word || (word.length >= 3 && /^\p{L}+$/u.test(word) && term.startsWith(word))));
  });
}

/** Où en est une classe, en une phrase : ce qui est fait, puis ce qui vient. */
export function progressLine(classInfo: ClassInfo, sources: AnswerSources, locale: AppLocale): { hint: string; focusKey?: string } {
  const copy = COPY[locale];
  let progress;
  try { progress = sources.readLessons && classProgress(sources.readLessons(classInfo.id)); } catch { return { hint: copy.unreadable }; }
  if (!progress?.total) return { hint: copy.empty };
  const { done, total, last, next } = progress;
  const forecast = sources.forecasts?.find(item => item.classInfo.id === classInfo.id);
  const parts = !last ? next ? [copy.first(named(next, locale))] : []
    : [next ? copy.next(named(next, locale)) : copy.allDated,
      copy.last(named(last, locale), last.date && companionDay(last.date, locale)),
      ...(next ? [copy.dated(new Intl.NumberFormat(locale, { style: 'percent' }).format(done / total))] : []),
      ...(next && forecast?.projectedFinish ? [copy.finish(companionDay(forecast.projectedFinish, locale))]
        : next && forecast && forecast.shortfallSessions > 0 ? [copy.short(new Intl.NumberFormat(locale).format(forecast.shortfallSessions))] : [])];
  return { hint: parts.join(' · '), ...(next ?? last ? { focusKey: (next ?? last)!.key } : {}) };
}

export function answerQuestion(query: string, sources: AnswerSources, locale: AppLocale): { checks: boolean; rows: AnswerRow[] } {
  const { intent, rest } = readQuestion(query);
  const copy = COPY[locale];
  const targets = intent ? classesFor(rest, sources, locale) : [];
  const rows: AnswerRow[] = [];
  const add = (id: string, title: string, hint: string, action?: GuidanceAction) => rows.push({ id: `answer:${id}`, kind: 'answer', title, hint, ...(action ? { action } : {}) });
  const label = (name: string) => companionClassName(name, locale);

  if (intent === 'today' && targets.length) {
    const planned = targets.map(item => ({ item, status: sources.scheduleStatusByClassId?.get(item.id) }))
      .filter(({ status }) => status && status.state !== 'none')
      .sort((a, b) => (a.status!.dayOffset ?? 0) - (b.status!.dayOffset ?? 0) || (a.status!.startMin ?? 0) - (b.status!.startMin ?? 0));
    const sameDay = planned.filter(({ status }) => (status!.dayOffset ?? 0) === 0);
    for (const { item, status } of (sameDay.length ? sameDay : planned.slice(0, 3))) {
      const { hint, focusKey } = progressLine(item, sources, locale);
      add(item.id, `${label(item.name)} · ${status!.label}`, hint, { type: 'open-class', classId: item.id, ...(focusKey ? { focusKey } : {}) });
    }
    if (!rows.length) add('no-session', copy.noSession, copy.noSessionHint, { type: 'schedule', classId: targets[0].id });
  } else if (intent === 'progress') {
    for (const item of targets) {
      const { hint, focusKey } = progressLine(item, sources, locale);
      add(item.id, label(item.name), hint, { type: 'open-class', classId: item.id, ...(focusKey ? { focusKey } : {}) });
    }
  } else if (intent === 'assessments' && targets.length) {
    for (const item of upcomingAssessments(targets, sources.config, sources.calendar, sources.today).slice(0, 6)) {
      add(`${item.classInfo.id}:${item.type}:${item.num}:${item.date}`, `${KINDS[locale][item.type]} ${new Intl.NumberFormat(locale).format(item.num)} · ${label(item.classInfo.name)}`,
        `${companionDay(item.date, locale)} · ${copy.days(daysBetween(sources.today, item.date))}`, { type: 'open-evaluations', classId: item.classInfo.id, entry: 'all' });
    }
    if (!rows.length) add('no-assessment', copy.noAssessment, copy.noAssessmentHint, { type: 'open-evaluations', classId: targets[0].id, entry: 'all' });
  } else if (intent === 'breaks') {
    for (const item of upcomingBreaks(sources.calendar, sources.config.schoolYearStart, sources.today).slice(0, 4)) {
      const when = item.start === item.end ? companionDay(item.start, locale) : copy.range(companionDay(item.start, locale), companionDay(item.end, locale));
      add(`break:${item.start}`, item.name, `${when} · ${item.start <= sources.today ? copy.now : copy.days(daysBetween(sources.today, item.start))}`);
    }
    if (!rows.length) add('no-break', copy.noBreak, copy.noBreakHint);
  }

  // Le même mot peut aussi être un contenu : « contrôle », « Rolle », « limites ».
  const sought = intent ? queryWords(query).filter(word => rest.includes(word)) : rest;
  if (!intent || (sought.length && !rows.length)) {
    for (const { classInfo, place, type } of searchNotebooks(sources.classes, sources.readLessons, sought)) rows.push({
      id: `content:${classInfo.id}:${place.key}`, kind: 'content', title: place.title,
      hint: [label(classInfo.name), type, place.chapter && bidiIsolate(place.chapter), place.date && companionDay(place.date, locale)].filter(Boolean).join(' · '),
      action: { type: 'open-class', classId: classInfo.id, focusKey: place.key },
    });
  }
  return { checks: intent === 'check', rows };
}
