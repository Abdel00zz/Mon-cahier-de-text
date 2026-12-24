import { clamp } from 'es-toolkit';
import type { AppConfig, ClassInfo, NotificationSettings } from '../../types/index.js';
import { getDaySessionBlocks, getDayTeachingBlocks, type SessionBlock } from '../calendar/timetable.js';
import { deviceClockMinutes, getEffectiveSchoolYear, isHoliday, isVacation, isWeeklyRestDay, todayInMorocco, type HolidayCalendar } from '../calendar/calendar.js';
import { dateTimeFormat } from '../../lib/formatters.js';
import { millisecondsUntilNextMoroccoDay } from '../../platform/mobileScheduling.js';
import { sessionReminderMinutes } from './sessionReminderTiming.js';

interface SessionAlert { id: string; kind: 'end' | 'missing'; classIds: string[]; date: string; minute: number; end: number; remainingMinutes?: number }
const reminderMinutes = (value: number | undefined, fallback: number, max = 30): number =>
  Number.isFinite(value) ? clamp(Math.round(value!), 1, max) : fallback;
export const moroccoClockMinutes = (now: Date, zone = 'Africa/Casablanca'): number => {
  if (!zone || zone === 'local') return deviceClockMinutes(now);
  try {
    const parts = dateTimeFormat('en', { timeZone: zone, hourCycle: 'h23', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(now);
    const part = (type: string) => Number(parts.find(value => value.type === type)?.value ?? 0);
    return part('hour') * 60 + part('minute') + part('second') / 60 + now.getMilliseconds() / 60_000;
  } catch {
    return deviceClockMinutes(now);
  }
};
/** Un téléphone gèle la page dès que l'écran s'éteint : le rappel manqué reste utile une heure. */
const MISSING_REMINDER_WINDOW = 60;
/**
 * Quand un rappel a encore un sens, en minutes de la journée [de, à[. Seule source de ces bornes,
 * pour la page comme pour le serveur. Le rappel de fin vaut jusqu'à la sonnerie, jamais après.
 */
export function sessionAlertWindows(settings: Partial<NotificationSettings> | undefined, date: string, end: number) {
  const missingFrom = end + reminderMinutes(settings?.missingDateReminderMinutes, 5);
  return [
    ...(settings?.sessionEndReminderEnabled ?? true ? [{ id: `cdt-session-end-${date}-${end}`, kind: 'end' as const, from: end - sessionReminderMinutes(settings), to: end }] : []),
    ...(settings?.missingDateReminderEnabled ?? true ? [{ id: `cdt-session-missing-${date}-${end}`, kind: 'missing' as const, from: missingFrom, to: missingFrom + MISSING_REMINDER_WINDOW }] : []),
  ];
}
/** Pure detector, shared by reminder dispatch and optional current-class navigation. */
export function detectSessionAlerts(config: Partial<AppConfig>, classes: ClassInfo[], calendar: HolidayCalendar, now: Date, hasDate: (id: string, date: string) => boolean) {
  const today = todayInMorocco(now, calendar);
  let nextCheckDelay = millisecondsUntilNextMoroccoDay(now, calendar);
  const minute = moroccoClockMinutes(now, calendar.fuseau);
  const year = getEffectiveSchoolYear(calendar, config.schoolYearStart, today);
  const settings = config.notificationSettings;
  const holidays = isHoliday(today, calendar) || isVacation(today, calendar);
  const absent = config.absences?.some(period => today >= period.debut && today <= period.fin);
  if (isWeeklyRestDay(today) || absent || today < year.debut || today > year.fin) return { current: [] as SessionBlock[], events: [] as SessionAlert[], today, nextCheckDelay };
  const ids = new Set(classes.map(item => item.id));
  const blocks = getDaySessionBlocks(
    config.timetable ?? [],
    new Date(`${today}T12:00:00Z`).getUTCDay(),
    config.timetableClock,
  ).filter(block => ids.has(block.classId));
  const teachingBlocks = getDayTeachingBlocks(config.timetable, new Date(`${today}T12:00:00Z`).getUTCDay(), config.timetableClock)
    .filter(block => ids.has(block.classId));
  const current = holidays ? [] : teachingBlocks.filter(block => minute >= block.startMin && minute < block.endMin);
  const wakeAt = (boundary: number) => {
    if (boundary > minute) nextCheckDelay = Math.min(nextCheckDelay, (boundary - minute) * 60_000 + 100);
  };
  if (!holidays) teachingBlocks.forEach(block => { wakeAt(block.startMin); wakeAt(block.endMin); });
  if (!(settings?.enabled ?? true) || ((settings?.quietDuringVacations ?? true) && holidays)) return { current, events: [] as SessionAlert[], today, nextCheckDelay };
  const groups = new Map<number, SessionBlock[]>();
  blocks.forEach(block => groups.set(block.endMin, [...groups.get(block.endMin) ?? [], block]));
  const events: SessionAlert[] = [];
  for (const [end, group] of groups) {
    // Une page réveillée en retard annonce le temps qui reste vraiment ; le registre
    // des réclamations garantit une seule diffusion par séance.
    for (const { id, kind, from, to } of sessionAlertWindows(settings, today, end)) {
      wakeAt(from); wakeAt(Math.min(from + 1, to));
      if (minute < from || minute >= to) continue;
      const concerned = group.filter(block => kind === 'end' ? minute >= block.startMin : !hasDate(block.classId, today));
      if (concerned.length) events.push({ id, kind, classIds: concerned.map(block => block.classId).sort(), date: today, minute: from, end,
        ...(kind === 'end' ? { remainingMinutes: Math.ceil(end - minute) } : {}) });
    }
  }
  return { current, events, today, nextCheckDelay };
}
