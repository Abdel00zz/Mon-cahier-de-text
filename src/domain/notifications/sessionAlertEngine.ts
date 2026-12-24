import { clamp } from 'es-toolkit';
import type { AppConfig, ClassInfo } from '../../types/index.js';
import { getDaySessionBlocks, getDayTeachingBlocks, type SessionBlock } from '../calendar/timetable.js';
import { deviceClockMinutes, getEffectiveSchoolYear, isHoliday, isVacation, isWeeklyRestDay, todayInMorocco, type HolidayCalendar } from '../calendar/calendar.js';
import { dateTimeFormat } from '../../lib/formatters.js';
import { millisecondsUntilNextMoroccoDay } from '../../platform/mobileScheduling.js';
import { sessionReminderMinutes } from './sessionReminderTiming.js';

interface SessionAlert { id: string; kind: 'end' | 'missing'; classIds: string[]; date: string; minute: number; remainingMinutes?: number }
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
  const lead = sessionReminderMinutes(settings);
  const grace = reminderMinutes(settings?.missingDateReminderMinutes, 5);
  for (const [end, group] of groups) {
    // Valable jusqu'à la sonnerie, jamais après : une page réveillée en retard annonce le temps qui reste vraiment.
    // Le registre des réclamations garantit une seule diffusion par séance.
    const due = end - lead;
    if (settings?.sessionEndReminderEnabled ?? true) { wakeAt(due); wakeAt(Math.min(due + 1, end)); }
    if (settings?.missingDateReminderEnabled ?? true) { wakeAt(end + grace); wakeAt(end + grace + 1); }
    if ((settings?.sessionEndReminderEnabled ?? true) && minute >= due && minute < end) {
      const active = group.filter(block => minute >= block.startMin);
      if (active.length) events.push({ id: `cdt-session-end-${today}-${end}`, kind: 'end', classIds: active.map(block => block.classId).sort(), date: today, minute: due, remainingMinutes: Math.ceil(end - minute) });
    }
    if ((settings?.missingDateReminderEnabled ?? true) && minute >= end + grace && minute < end + grace + MISSING_REMINDER_WINDOW) {
      const missing = group.filter(block => !hasDate(block.classId, today));
      if (missing.length) events.push({ id: `cdt-session-missing-${today}-${end}`, kind: 'missing', classIds: missing.map(block => block.classId).sort(), date: today, minute: end + grace });
    }
  }
  return { current, events, today, nextCheckDelay };
}
