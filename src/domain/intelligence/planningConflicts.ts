import type { ClassInfo, ClassSchedule, LessonsData, TimetableEntry } from '../../types';
import type { HolidayCalendar } from '../calendar/calendar';
import { validateSessionDate } from '../calendar/dateValidation';
import { recordedSessionDates } from '../assistant/notebookFollowup';
import { buildClassPlannedAssessments } from './pedagogicalBrainHelpers';
import type { PedagogicalBrainConfig, PlanningClassConflict } from './pedagogicalBrainTypes';

/**
 * Chevauchements de planification : ce que le cahier, l'emploi du temps, le
 * contrôle continu et le calendrier officiel disent de contradictoire.
 *
 * - `timetable-overlap` : deux classes sur le même créneau de la semaine ;
 * - `assessment-unavailable` : un devoir à venir tombe un jour férié, pendant
 *   les vacances, une absence, un jour sans cours avec cette classe, après la
 *   fin des cours du niveau ou un jour d'examen officiel ;
 * - `session-unavailable` : une séance du cahier est datée un jour férié,
 *   pendant les vacances ou une absence déclarée (faute de frappe probable).
 *
 * Les mêmes règles que la saisie d'une date (dateValidation) : aucun
 * avertissement inventé, seulement ceux que le professeur verrait en saisissant.
 */

const ASSESSMENT_BLOCKERS = new Set(['weekly-rest', 'not-scheduled', 'holiday', 'vacation', 'absence', 'study-ended', 'official-exam']);
const SESSION_BLOCKERS = new Set(['holiday', 'vacation', 'absence']);

/** Créneaux partagés par deux classes : une par paire, rattachée à la première classe de la liste. */
export function detectTimetableOverlaps(
  classes: readonly Pick<ClassInfo, 'id' | 'name'>[], timetable: readonly TimetableEntry[] | undefined,
): PlanningClassConflict[] {
  const order = new Map(classes.map((item, index) => [item.id, index]));
  const byCell = new Map<string, Set<string>>();
  for (const entry of timetable ?? []) {
    if (!order.has(entry.classId)) continue;
    const key = `${entry.day}:${entry.slot}`;
    (byCell.get(key) ?? byCell.set(key, new Set()).get(key)!).add(entry.classId);
  }
  const pairs = new Map<string, number>();
  for (const ids of byCell.values()) {
    const sorted = [...ids].sort((a, b) => order.get(a)! - order.get(b)!);
    for (let i = 0; i < sorted.length; i += 1) {
      for (let j = i + 1; j < sorted.length; j += 1) {
        const key = `${sorted[i]}|${sorted[j]}`;
        pairs.set(key, (pairs.get(key) ?? 0) + 1);
      }
    }
  }
  return [...pairs].map(([key, count]) => {
    const [first, second] = key.split('|').map(id => classes[order.get(id)!]);
    return { classInfo: first, kind: 'timetable-overlap' as const, count, otherClassName: second.name };
  });
}

/** Devoirs à venir et séances du cahier datés un jour où la classe ne peut pas avoir cours. */
export function detectClassDateConflicts(
  classInfo: Pick<ClassInfo, 'id' | 'name'> & Partial<Pick<ClassInfo, 'cycle' | 'subject'>>,
  lessons: LessonsData,
  config: PedagogicalBrainConfig,
  schedules: readonly ClassSchedule[],
  calendar: HolidayCalendar,
  today: string,
): PlanningClassConflict[] {
  const dateConfig = { schedules: [...schedules], absences: config.absences, schoolYearStart: config.schoolYearStart };
  const blocked = (date: string, blockers: ReadonlySet<string>) =>
    validateSessionDate(date, classInfo, dateConfig, 'fr', calendar).some(warning => blockers.has(warning.type));
  const conflicts: PlanningClassConflict[] = [];
  const assessments = buildClassPlannedAssessments(classInfo.id, config, calendar.anneeScolaire.libelle)
    .map(item => item.dateISO?.slice(0, 10))
    .filter((date): date is string => !!date && date >= today && blocked(date, ASSESSMENT_BLOCKERS))
    .sort();
  if (assessments.length) conflicts.push({ classInfo, kind: 'assessment-unavailable', count: assessments.length, sampleDate: assessments[0] });
  const sessions = recordedSessionDates(lessons).filter(date => blocked(date, SESSION_BLOCKERS));
  if (sessions.length) conflicts.push({ classInfo, kind: 'session-unavailable', count: sessions.length, sampleDate: sessions[0] });
  return conflicts;
}
