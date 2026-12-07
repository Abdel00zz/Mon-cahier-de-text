import type { ClassInfo, LessonsData } from '../../types';
import { recordedSessionDates } from './notebookFollowup';

const DAY_MS = 86_400_000;
/** Une classe tenue depuis au moins deux semaines : l'app a fait ses preuves. */
const MIN_CLASS_AGE_DAYS = 14;
/** Au moins trois séances datées sur les sept derniers jours : une semaine bien tenue. */
const MIN_RECENT_SESSIONS = 3;
const RECENT_WINDOW_DAYS = 7;

const isoDay = (time: number) => new Date(time).toISOString().slice(0, 10);

/**
 * Moment où recommander l'app a du sens : l'enseignant s'en sert vraiment.
 * Preuves locales uniquement ; un cahier illisible ne compte pas.
 */
export function isShareMoment(classes: readonly Pick<ClassInfo, 'id' | 'createdAt'>[], readLessons: ((id: string) => LessonsData) | undefined,
  today: string, now: number): boolean {
  if (!readLessons) return false;
  const from = isoDay(Date.parse(`${today}T12:00:00Z`) - (RECENT_WINDOW_DAYS - 1) * DAY_MS);
  return classes.some(classInfo => {
    const created = classInfo.createdAt ? Date.parse(classInfo.createdAt) : NaN;
    if (!Number.isFinite(created) || created > now || now - created < MIN_CLASS_AGE_DAYS * DAY_MS) return false;
    try {
      const recent = recordedSessionDates(readLessons(classInfo.id)).filter(date => date >= from && date <= today);
      return recent.length >= MIN_RECENT_SESSIONS;
    } catch { return false; }
  });
}
