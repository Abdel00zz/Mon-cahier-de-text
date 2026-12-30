import type { ClassInfo, LessonsData, ScheduleSlot } from '../../types';
import { sessionDateKeys, visibleNotebookRows } from '../evaluations/homeworkPlacement';
import { countExpectedSessions, getEffectiveSchoolYear, listExpectedSessionDates, type HolidayCalendar } from '../calendar/calendar';
import { getClassTeachingEnd } from '../evaluations/officialStudentEvents';
import type { FollowupConfig } from '../assistant/notebookFollowup';

/**
 * Prévision de fin de programme, calculée sur l'appareil (aucune donnée ne sort).
 *
 * 1. Rythme : pour chaque date de séance passée, x = séances prévues depuis la
 *    première (emploi du temps, fériés, vacances, absences), y = contenus datés
 *    cumulés. La pente est estimée par l'estimateur de Theil–Sen (médiane des
 *    pentes de toutes les paires) : robuste, une rafale de saisie ou une
 *    semaine creuse ne la fausse pas (point de rupture ≈ 29 %).
 * 2. Besoin : contenus restants (non datés ou datés dans le futur) / rythme.
 * 3. Capacité : séances encore prévues jusqu'à la fin des cours du niveau
 *    (bulletin officiel), hors fériés, vacances et absences déclarées.
 *
 * Un écart n'est signalé que s'il est net (≥ 2 séances et ≥ 10 %), avec assez
 * d'historique pour être fiable : jamais d'alerte sur trois séances.
 */
export interface ProgressionForecast {
  classInfo: Pick<ClassInfo, 'id' | 'name'>;
  remainingItems: number;
  /** Contenus traités par séance prévue (pente de Theil–Sen). */
  itemsPerSession: number;
  neededSessions: number;
  availableSessions: number;
  /** Séances qui manqueraient au rythme actuel (> 0 : en retard). */
  shortfallSessions: number;
  confidence: 'medium' | 'high';
  teachingEnd: string;
  /** Date de la séance où le programme serait bouclé au rythme actuel (absente si elle dépasse la fin des cours). */
  projectedFinish?: string;
}

const CONTAINERS = new Set(['chapter', 'section', 'subsection', 'subsubsection']);
const MIN_DATES = 6;
const MIN_SPAN_SESSIONS = 6;
const RECENT_DATES = 40;

const median = (values: number[]): number => {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = sorted.length >> 1;
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};

/** Pente de Theil–Sen et dispersion relative de ses pentes (écart interquartile / médiane). */
export function theilSen(points: readonly { x: number; y: number }[]): { slope: number; spread: number } | undefined {
  const slopes: number[] = [];
  for (let i = 0; i < points.length; i += 1) {
    for (let j = i + 1; j < points.length; j += 1) {
      const dx = points[j].x - points[i].x;
      if (dx > 0) slopes.push((points[j].y - points[i].y) / dx);
    }
  }
  if (slopes.length < 3) return undefined;
  slopes.sort((a, b) => a - b);
  const slope = median(slopes);
  const q = (p: number) => slopes[Math.min(slopes.length - 1, Math.floor(p * slopes.length))];
  return { slope, spread: slope > 0 ? (q(0.75) - q(0.25)) / slope : Infinity };
}

export function forecastProgression(
  classInfo: Pick<ClassInfo, 'id' | 'name'> & Partial<Pick<ClassInfo, 'cycle' | 'subject'>>,
  lessons: LessonsData,
  slots: readonly ScheduleSlot[],
  config: FollowupConfig,
  calendar: HolidayCalendar,
  today: string,
): ProgressionForecast | undefined {
  if (!slots.length) return undefined;
  const year = getEffectiveSchoolYear(calendar, config.schoolYearStart, today);
  if (today < year.debut || today > year.fin) return undefined;
  const teachingEnd = getClassTeachingEnd({ name: classInfo.name, cycle: classInfo.cycle, subject: classInfo.subject ?? '' }, year) ?? year.fin;
  if (today >= teachingEnd) return undefined;
  // Les absences déclarées retirent des séances, comme des vacances.
  const absences = (config.absences ?? []).filter(item => item.debut && item.fin && item.debut <= item.fin)
    .map(item => ({ nom: item.motif ?? 'Absence', debut: item.debut, fin: item.fin }));
  const workCalendar: HolidayCalendar = { ...calendar, vacances: [...calendar.vacances, ...absences] };

  const perDate = new Map<string, number>();
  let remainingItems = 0;
  // Les lignes du tableau, sans les titres ni les lignes libres : ni l'un ni
  // l'autre n'est un contenu à traiter, les compter inventerait un retard.
  for (const { elementType, data } of visibleNotebookRows(lessons)) {
    const type = (data as { type?: string }).type ?? '';
    if (CONTAINERS.has(elementType) || CONTAINERS.has(type) || type === 'free') continue;
    // « Du 14/09 au 21/09 » : le contenu est traité dès sa première séance.
    const date = sessionDateKeys(data.date)[0] ?? '';
    if (date >= year.debut && date <= today) perDate.set(date, (perDate.get(date) ?? 0) + 1);
    else remainingItems += 1;
  }
  const dates = [...perDate.keys()].sort();
  if (dates.length < MIN_DATES || remainingItems < 5) return undefined;
  const first = dates[0];
  let cumulative = 0;
  const points = dates.map(date => {
    cumulative += perDate.get(date)!;
    return { x: countExpectedSessions(first, date, [...slots], workCalendar), y: cumulative };
  }).slice(-RECENT_DATES);
  if (points[points.length - 1].x - points[0].x < MIN_SPAN_SESSIONS) return undefined;
  const fit = theilSen(points);
  if (!fit || fit.slope <= 0) return undefined;

  const tomorrow = new Date(Date.parse(`${today}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
  const availableSessions = countExpectedSessions(tomorrow, teachingEnd, [...slots], workCalendar);
  const neededSessions = Math.ceil(remainingItems / fit.slope);
  return {
    projectedFinish: projectFinish(tomorrow, teachingEnd, slots, workCalendar, neededSessions),
    classInfo: { id: classInfo.id, name: classInfo.name },
    remainingItems,
    itemsPerSession: Math.round(fit.slope * 100) / 100,
    neededSessions,
    availableSessions,
    shortfallSessions: neededSessions - availableSessions,
    confidence: dates.length >= 12 && fit.spread < 0.5 ? 'high' : 'medium',
    teachingEnd,
  };
}

/** Séance où le cumul des séances prévues atteint le besoin (séances doubles comptées). */
function projectFinish(from: string, to: string, slots: readonly ScheduleSlot[], calendar: HolidayCalendar, needed: number): string | undefined {
  const perWeekday = new Map<number, number>();
  for (const slot of slots) perWeekday.set(slot.weekday, (perWeekday.get(slot.weekday) ?? 0) + (slot.sessions ?? 1));
  let total = 0;
  for (const date of listExpectedSessionDates(from, to, [...slots], calendar)) {
    total += perWeekday.get(new Date(`${date}T12:00:00Z`).getUTCDay()) ?? 1;
    if (total >= needed) return date;
  }
  return undefined;
}

/** Un retard net et fiable, pas une variation ordinaire du rythme. */
export const isBehindSchedule = (forecast: ProgressionForecast): boolean =>
  forecast.shortfallSessions >= 2 && forecast.neededSessions > forecast.availableSessions * 1.1;
