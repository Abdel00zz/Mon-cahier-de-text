import { addDaysIso } from './dataUtils.js';
import type { AppConfig, LessonsData } from '../../types';
import { absenceDates, classSessionsDuring, notebookSessionDates } from './absenceInjection.js';
import type { LessonRow } from './lessonRows.js';
import { groupLessonRows } from './tableRows.js';

export interface AbsenceSession {
    date: string;
    reasons: string[];
}

/** Pure projection of administrative settings. No lesson nodes or indices are created. */
export function buildAbsenceSessions(config: Pick<AppConfig, 'absences' | 'timetable' | 'timetableClock'>,
    classId: string, lessons: LessonsData): AbsenceSession[] {
    const recordedDates = notebookSessionDates(lessons);
    const byDate = new Map<string, Set<string>>();
    for (const period of config.absences ?? []) {
        const covered = new Set(absenceDates(period));
        const scheduled = classSessionsDuring(config.timetable, config.timetableClock, period, [classId]);
        const dates = new Set([...recordedDates.filter(date => covered.has(date)), ...scheduled.flatMap(entry => entry.dates)]);
        for (const date of dates) {
            const reasons = byDate.get(date) ?? new Set<string>();
            const reason = period.motif?.trim();
            if (reason) reasons.add(reason);
            byDate.set(date, reasons);
        }
    }
    return [...byDate].sort(([a], [b]) => a.localeCompare(b))
        .map(([date, reasons]) => ({ date, reasons: [...reasons].sort() }));
}

export interface AbsenceDisplayRow {
    kind: 'absence';
    key: string;
    session: AbsenceSession;
    sessions: readonly AbsenceSession[];
}

/** Shared remarks appear once; different remarks keep their associated dates. */
export function absenceRemarkGroups(sessions: readonly AbsenceSession[]) {
    const groups: Array<{ dates: string[]; reasons: string[] }> = [];
    let previousIdentity = '';
    for (const session of sessions) {
        const identity = JSON.stringify(session.reasons.map(reason => reason.normalize('NFC').trim().replace(/\s+/g, ' ')).sort());
        const previous = groups.at(-1);
        if (previous && identity === previousIdentity) previous.dates.push(session.date);
        else groups.push({ dates: [session.date], reasons: [...session.reasons] });
        previousIdentity = identity;
    }
    return groups;
}

type GroupedRows = ReturnType<typeof groupLessonRows>;

/**
 * Une séance d'absence décale toutes les positions suivantes : la projection
 * n'est donc pas indexée par `groupLessonRows` (qui ne connaît que la liste
 * source). L'éditeur et le tableau demandent pourtant le MÊME groupement au
 * même rendu ; on le mémorise par couple (liste source, séances), deux clés
 * faibles qui disparaissent avec le cahier et la configuration.
 */
const absenceGroupingCache = new WeakMap<LessonRow[], WeakMap<readonly AbsenceSession[], GroupedRows>>();

/** A certificate is a visual session boundary: repeated content must not merge
 * across it. Both editing targets and the screen use this grouping, with the
 * original coordinates intact. Positions here belong only to the projection.
 */
export function groupRowsWithAbsences(source: LessonRow[], sessions: readonly AbsenceSession[]): GroupedRows {
    if (sessions.length === 0) return groupLessonRows(source);
    let bySessions = absenceGroupingCache.get(source);
    if (!bySessions) {
        bySessions = new WeakMap();
        absenceGroupingCache.set(source, bySessions);
    }
    const cached = bySessions.get(sessions);
    if (cached) return cached;

    let gap = 0;
    let previousDate = '';
    const projected = source.map(row => {
        const date = addDaysIso(row.data.date, 0);
        if (date && previousDate && sessions.some(session => session.date >= previousDate && session.date < date)) gap++;
        if (date) previousDate = date;
        return { ...row, position: row.position + gap };
    });
    const grouped = groupLessonRows(projected);
    bySessions.set(sessions, grouped);
    return grouped;
}

/** Insert display-only rows after the latest preceding session, keeping the
 * original course order, coordinates and grouping intact on screen and paper.
 * Adjacent certificates share their content cell, retaining every dated session.
 * A course row always ends the run; long runs are bounded like course merges.
 */
export function withAbsenceRows<T>(rows: T[], sessions: readonly AbsenceSession[],
    datesOf: (row: T) => readonly string[]): Array<T | AbsenceDisplayRow> {
    const slots = new Map<number, AbsenceDisplayRow[]>();
    for (const session of sessions) {
        let after = -1;
        let latest = '';
        rows.forEach((row, index) => {
            for (const rawDate of datesOf(row)) {
                const date = addDaysIso(rawDate, 0);
                if (date <= session.date && date >= latest) { latest = date; after = index; }
            }
        });
        const slot = slots.get(after) ?? [];
        const previous = slot.at(-1);
        if (previous && previous.sessions.length < 120) previous.sessions = [...previous.sessions, session];
        else slot.push({ kind: 'absence', key: `absence:${session.date}`, session, sessions: [session] });
        slots.set(after, slot);
    }
    const result: Array<T | AbsenceDisplayRow> = [...(slots.get(-1) ?? [])];
    rows.forEach((row, index) => { result.push(row, ...(slots.get(index) ?? [])); });
    return result;
}
