import type { AppLocale, ClassInfo, LessonsData } from '../../types';
import type { SessionScheduleStatus } from '../../domain/calendar/sessionScheduleStatus';
import type { HolidayCalendar } from '../../domain/calendar/calendar';
import type { GuidanceAction, GuidanceConfig } from '../../domain/assistant/classGuidance';
import { classProgress } from '../../domain/assistant/companionFacts';
import type { ProgressionForecast } from '../../domain/intelligence/progressionForecast';
import type { NotebookPlace } from '../../domain/notebook/notebookPlace';
import { bidiIsolate } from '../../lib/text/textDirection';
import { ANSWER_COPY } from './companionAnswerCopy';
import { companionDay } from './companionDay';

/** Ce que le compagnon peut lire, et la forme d'une ligne de réponse. */
export interface AnswerSources {
  classes: readonly ClassInfo[];
  config: GuidanceConfig;
  calendar: HolidayCalendar;
  today: string;
  readLessons?: (classId: string) => LessonsData;
  scheduleStatusByClassId?: ReadonlyMap<string, SessionScheduleStatus>;
  forecasts?: readonly ProgressionForecast[];
}
export interface AnswerRow { id: string; kind: 'answer' | 'student' | 'content'; title: string; hint: string; action?: GuidanceAction }

const named = (place: NotebookPlace, locale: AppLocale) => locale === 'fr' ? `« ${bidiIsolate(place.title)} »` : locale === 'ar' ? `«${bidiIsolate(place.title)}»` : `“${bidiIsolate(place.title)}”`;

/** Où en est une classe, en une phrase : ce qui est fait, puis ce qui vient. */
export function progressLine(classInfo: ClassInfo, sources: AnswerSources, locale: AppLocale): { hint: string; focusKey?: string } {
  const copy = ANSWER_COPY[locale];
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
