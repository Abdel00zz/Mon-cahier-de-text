import type { AbsencePeriod, AppConfig, ClassInfo } from '../../types';
import { addDaysISO, countExpectedSessions, getEffectiveSchoolYear, getWeekday, isWeeklyRestDay, type HolidayCalendar } from './calendar';
import { effectiveSchedules, getDaySessionBlocks, type SessionBlock } from './timetable';

/*
 * JOURS DE COURS — ce qui est réellement enseigné un jour donné : l'emploi du
 * temps, moins les dimanches, les vacances, les jours fériés et les absences
 * déclarées. Une seule règle pour le robot et la prévision de programme.
 */
type TeachingConfig = Partial<Pick<AppConfig, 'timetable' | 'timetableClock' | 'schedules' | 'absences' | 'schoolYearStart'>>;

/** Les absences déclarées retirent des séances, comme des vacances. */
export const teachingCalendar = (calendar: HolidayCalendar, absences: readonly AbsencePeriod[] | undefined): HolidayCalendar => ({
  ...calendar,
  vacances: [...calendar.vacances, ...(absences ?? []).filter(item => item.debut && item.fin && item.debut <= item.fin)
    .map(item => ({ nom: item.motif ?? 'Absence', debut: item.debut, fin: item.fin }))],
});

export type ClosedDay = { reason: 'rest' | 'absence' | 'outside-year' } | { reason: 'break'; name: string };

/** Pourquoi il n'y a pas cours ce jour-là ; `undefined` quand l'établissement est ouvert. */
export function closedOn(date: string, config: TeachingConfig, calendar: HolidayCalendar): ClosedDay | undefined {
  const name = calendar.vacances.find(item => date >= item.debut && date <= item.fin)?.nom ?? calendar.joursFeries.find(item => item.date === date)?.nom;
  if (name) return { reason: 'break', name };
  const year = getEffectiveSchoolYear(calendar, config.schoolYearStart, date);
  if (date < year.debut || date > year.fin) return { reason: 'outside-year' };
  if (isWeeklyRestDay(date)) return { reason: 'rest' };
  if (config.absences?.some(item => date >= item.debut && date <= item.fin)) return { reason: 'absence' };
  return undefined;
}

/** Séances prévues ce jour-là, dans l'ordre des heures. */
export const sessionsOn = (date: string, classes: readonly Pick<ClassInfo, 'id'>[], config: TeachingConfig, calendar: HolidayCalendar): SessionBlock[] =>
  closedOn(date, config, calendar) ? []
    : getDaySessionBlocks(config.timetable, getWeekday(date), config.timetableClock).filter(block => classes.some(item => item.id === block.classId));

/** Séances d'une classe de `from` inclus à `date` exclue ; `undefined` sans emploi du temps. */
export function sessionsBefore(classId: string, from: string, date: string, config: TeachingConfig, calendar: HolidayCalendar): number | undefined {
  const slots = effectiveSchedules(config).find(item => item.classId === classId)?.slots;
  return slots?.length ? countExpectedSessions(from, addDaysISO(date, -1), slots, teachingCalendar(calendar, config.absences)) : undefined;
}
