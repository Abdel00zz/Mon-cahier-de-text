import type { AppLocale, ClassInfo } from '../../types';
import { addDaysISO, localizeCalendarName } from '../../domain/calendar/calendar';
import { formatHourMinute } from '../../domain/calendar/sessionScheduleStatus';
import { closedOn, sessionsOn, type ClosedDay } from '../../domain/calendar/teachingDays';
import { getTimetableDisplayRange, type SessionBlock } from '../../domain/calendar/timetable';
import type { AskedPeriod } from '../../domain/assistant/companionWhen';
import { contentsOn, upcomingAssessments, type UpcomingAssessment } from '../../domain/assistant/companionFacts';
import { bidiIsolate } from '../../lib/text/textDirection';
import { ANSWER_COPY, KINDS } from './companionAnswerCopy';
import { progressLine, type AnswerRow, type AnswerSources } from './companionProgress';
import { companionClassName } from './companionClassName';
import { companionDay } from './companionDay';

/*
 * UN JOUR, UNE SEMAINE — la première ligne répond, les suivantes détaillent :
 * les séances à venir avec leur heure et la suite du cours, ou, pour un jour
 * passé, ce qui a été daté dans les cahiers.
 */
const NEXT_SESSION_HORIZON = 90;
const capital = (value: string) => value.charAt(0).toUpperCase() + value.slice(1);

export const testName = ({ type, num }: Pick<UpcomingAssessment, 'type' | 'num'>, locale: AppLocale): string => `${KINDS[locale][type]} ${new Intl.NumberFormat(locale).format(num)}`;

/** Les intitulés officiels français portent leur nom arabe entre parenthèses : une langue suffit. */
export const breakName = (name: string, locale: AppLocale): string => {
  const localized = localizeCalendarName(name, locale);
  return locale === 'ar' ? localized : localized.replace(/\s*\([^()]*\p{Script=Arabic}[^()]*\)/gu, '');
};

export function periodRows({ from, to }: AskedPeriod, targets: readonly ClassInfo[], sources: AnswerSources, locale: AppLocale): AnswerRow[] {
  const { config, calendar, today } = sources;
  const copy = ANSWER_COPY[locale];
  const rows: AnswerRow[] = [];
  const add = (id: string, title: string, hint: string, action?: AnswerRow['action']) => rows.push({ id: `answer:${id}`, kind: 'answer', title, hint, ...(action ? { action } : {}) });
  const label = (classId: string) => companionClassName(targets.find(item => item.id === classId)?.name ?? '', locale);
  const time = (minutes: number) => formatHourMinute(minutes, locale);
  const hours = (block: SessionBlock) => { const shown = getTimetableDisplayRange(block.startMin, block.endMin, config.timetableClock); return bidiIsolate(`${time(shown.startMin)}\u00a0–\u00a0${time(shown.endMin)}`); };
  const why = (closed: ClosedDay) => closed.reason === 'break' ? breakName(closed.name, locale) : copy.reasons[closed.reason];
  const tests = upcomingAssessments(targets, config, calendar, from).filter(item => item.date <= to);
  const resume = () => {
    for (let date = from > today ? from : today, step = 0; step < NEXT_SESSION_HORIZON; step += 1) {
      date = addDaysISO(date, 1);
      if (sessionsOn(date, targets, config, calendar).length) return copy.resume(companionDay(date, locale));
    }
    return undefined;
  };

  if (from === to) {
    const day = capital(companionDay(from, locale, 'long'));
    if (from < today) {
      const done = targets.flatMap(item => {
        try { const places = contentsOn(sources.readLessons?.(item.id) ?? [], from); return places.length ? [{ item, places }] : []; } catch { return []; }
      });
      add(`day:${from}`, `${day} · ${copy.done(done.reduce((sum, { places }) => sum + places.length, 0))}`, tests.map(item => `${testName(item, locale)} · ${label(item.classInfo.id)}`).join(' · '));
      for (const { item, places } of done) add(`done:${item.id}`, label(item.id), places.map(place => bidiIsolate(place.title)).join(' · '), { type: 'open-class', classId: item.id, focusKey: places[0].key });
      return rows;
    }
    const closed = closedOn(from, config, calendar);
    const sessions = sessionsOn(from, targets, config, calendar);
    add(`day:${from}`, `${day} · ${closed ? copy.closed : sessions.length ? copy.sessions(sessions.length) : copy.noClassThen}`,
      sessions.length ? '' : [closed && why(closed), resume() ?? (closed ? undefined : copy.noSessionHint)].filter(Boolean).join(' · '));
    sessions.forEach((block, index) => {
      const item = targets.find(target => target.id === block.classId)!;
      const { hint, focusKey } = progressLine(item, sources, locale);
      add(`session:${block.classId}:${index}`, `${hours(block)} · ${label(item.id)}`, [...tests.filter(test => test.classInfo.id === item.id).map(test => testName(test, locale)), hint].join(' · '),
        { type: 'open-class', classId: item.id, ...(focusKey ? { focusKey } : {}) });
    });
    for (const test of tests) if (!sessions.some(block => block.classId === test.classInfo.id)) add(`test:${test.classInfo.id}:${test.type}:${test.num}`,
      `${testName(test, locale)} · ${label(test.classInfo.id)}`, '', { type: 'open-evaluations', classId: test.classInfo.id, entry: 'all' });
    return rows;
  }

  let total = 0;
  let pause: AnswerRow | undefined;
  let pauseStart = '';
  for (let date = from; date <= to; date = addDaysISO(date, 1)) {
    const sessions = sessionsOn(date, targets, config, calendar);
    const closed = closedOn(date, config, calendar);
    total += sessions.length;
    const given = tests.filter(item => item.date === date).map(item => `${testName(item, locale)} (${label(item.classInfo.id)})`);
    const name = capital(companionDay(date, locale));
    if (sessions.length || given.length) add(`day:${date}`, `${name} · ${closed ? copy.closed : sessions.length ? copy.sessions(sessions.length) : copy.noClassThen}`,
      [...(closed ? [why(closed)] : []), ...given, ...sessions.map(block => `${time(getTimetableDisplayRange(block.startMin, block.endMin, config.timetableClock).startMin)} ${bidiIsolate(label(block.classId))}`)].join(' · '));
    else if (closed?.reason === 'break' || closed?.reason === 'absence') {
      // Une semaine de vacances est une information, pas six.
      if (pause?.hint === why(closed)) pause.title = `${copy.range(pauseStart, companionDay(date, locale))} · ${copy.closed}`;
      else { add(`day:${date}`, `${name} · ${copy.closed}`, why(closed)); pause = rows.at(-1); pauseStart = companionDay(date, locale); }
      continue;
    }
    pause = undefined;
  }
  rows.unshift({ id: 'answer:week', kind: 'answer', title: `${copy.range(companionDay(from, locale), companionDay(to, locale))} · ${total ? copy.sessions(total) : copy.noClassThen}`,
    hint: total ? '' : resume() ?? copy.noSessionHint });
  return rows;
}
