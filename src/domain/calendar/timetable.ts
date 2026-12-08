import { uniq } from 'es-toolkit';
import { ClassSchedule, TimetableClockAssignment, TimetableClockPolicy, TimetableEntry } from '../../types/index.js';

/** Créneaux horaires de la grille (sans la colonne « 24 h » du modèle papier). */
export interface HourSlot {
    index: number;
    label: string;
    /** début/fin en minutes depuis minuit (heure locale de l'appareil) */
    startMin: number;
    endMin: number;
    /** Pedagogical grid labels; never used to schedule an alarm or detect a live lesson. */
    displayStartMin: number;
    displayEndMin: number;
    lunchBefore?: boolean; // affiche une pause déjeuner avant ce créneau
}

const HOUR_SLOTS: HourSlot[] = [
    { index: 0, label: '07h55–08h55', startMin: 475, endMin: 535, displayStartMin: 480, displayEndMin: 540 },
    { index: 1, label: '08h55–09h55', startMin: 535, endMin: 595, displayStartMin: 540, displayEndMin: 600 },
    { index: 2, label: '10h05–11h00', startMin: 605, endMin: 660, displayStartMin: 600, displayEndMin: 660 },
    { index: 3, label: '11h00–12h00', startMin: 660, endMin: 720, displayStartMin: 660, displayEndMin: 720 },
    { index: 4, label: '13h55–14h55', startMin: 835, endMin: 895, displayStartMin: 840, displayEndMin: 900, lunchBefore: true },
    { index: 5, label: '14h55–15h55', startMin: 895, endMin: 955, displayStartMin: 900, displayEndMin: 960 },
    { index: 6, label: '16h05–17h00', startMin: 965, endMin: 1020, displayStartMin: 960, displayEndMin: 1020 },
    { index: 7, label: '17h00–18h00', startMin: 1020, endMin: 1080, displayStartMin: 1020, displayEndMin: 1080 },
];

const TIMETABLE_CLOCK_MIN_OFFSET = -120;
const TIMETABLE_CLOCK_MAX_OFFSET = 120;
const TIMETABLE_CLOCK_STEP = 5;
export const DEFAULT_TIMETABLE_CLOCK: TimetableClockPolicy = {
    offsetMinutes: 0,
    version: 0,
    updatedAt: null,
};
export const DEFAULT_TIMETABLE_CLOCK_ASSIGNMENT: TimetableClockAssignment = {
    offsetMinutes: null,
    version: 0,
    updatedAt: null,
};

export const isValidTimetableClockOffset = (value: unknown): value is number =>
    typeof value === 'number'
    && Number.isInteger(value)
    && value >= TIMETABLE_CLOCK_MIN_OFFSET
    && value <= TIMETABLE_CLOCK_MAX_OFFSET
    && value % TIMETABLE_CLOCK_STEP === 0;

/** Frontière commune API/client : une politique invalide revient à l'horaire historique. */
export const normalizeTimetableClock = (value: unknown): TimetableClockPolicy => {
    if (!value || typeof value !== 'object') return DEFAULT_TIMETABLE_CLOCK;
    const raw = value as Partial<TimetableClockPolicy>;
    if (!isValidTimetableClockOffset(raw.offsetMinutes)) return DEFAULT_TIMETABLE_CLOCK;
    return {
        offsetMinutes: raw.offsetMinutes,
        version: typeof raw.version === 'number' && Number.isInteger(raw.version) && raw.version >= 0
            ? raw.version
            : 0,
        updatedAt: typeof raw.updatedAt === 'string' && Number.isFinite(Date.parse(raw.updatedAt))
            ? raw.updatedAt
            : null,
    };
};

export const normalizeTimetableClockAssignment = (value: unknown): TimetableClockAssignment => {
    if (!value || typeof value !== 'object') return DEFAULT_TIMETABLE_CLOCK_ASSIGNMENT;
    const raw = value as Partial<TimetableClockAssignment>;
    const offsetMinutes = raw.offsetMinutes === null || raw.offsetMinutes === undefined
        ? null
        : isValidTimetableClockOffset(raw.offsetMinutes) ? raw.offsetMinutes : null;
    return {
        offsetMinutes,
        version: typeof raw.version === 'number' && Number.isInteger(raw.version) && raw.version >= 0
            ? raw.version
            : 0,
        updatedAt: typeof raw.updatedAt === 'string' && Number.isFinite(Date.parse(raw.updatedAt))
            ? raw.updatedAt
            : null,
    };
};

/** La personnalisation du compte est prioritaire ; sinon le référentiel global s'applique. */
export const resolveTimetableClock = (
    globalClock: unknown,
    assignment: unknown,
): TimetableClockPolicy => {
    const globalPolicy = normalizeTimetableClock(globalClock);
    const userPolicy = normalizeTimetableClockAssignment(assignment);
    return userPolicy.offsetMinutes === null
        ? globalPolicy
        : {
            offsetMinutes: userPolicy.offsetMinutes,
            version: userPolicy.version,
            updatedAt: userPolicy.updatedAt,
        };
};

/** Au plus 49 décalages possibles (-120..+120 par pas de 5) : un calcul par valeur, jamais à chaque appel. */
const shiftedHourSlots = new Map<number, HourSlot[]>();

/** Translation pure : mêmes indices, durées, continuités et pause déjeuner. */
export const getHourSlots = (
    clock?: Pick<TimetableClockPolicy, 'offsetMinutes'> | number | null,
): HourSlot[] => {
    const requested = typeof clock === 'number' ? clock : clock?.offsetMinutes;
    const offsetMinutes = isValidTimetableClockOffset(requested) ? requested : 0;
    if (offsetMinutes === 0) return HOUR_SLOTS;
    const cached = shiftedHourSlots.get(offsetMinutes);
    if (cached) return cached;
    const hourLabel = (minutes: number): string => {
        const rest = minutes % 60;
        return `${String(Math.floor(minutes / 60)).padStart(2, '0')}h${rest === 0 ? '' : String(rest).padStart(2, '0')}`;
    };
    const shifted = HOUR_SLOTS.map(slot => {
        const startMin = slot.startMin + offsetMinutes;
        const endMin = slot.endMin + offsetMinutes;
        // L'étiquette suit l'horaire décalé : jamais « 08h–09h » pour un créneau de 08h30.
        return { ...slot, label: `${hourLabel(startMin)}–${hourLabel(endMin)}`, startMin, endMin,
            displayStartMin: slot.displayStartMin + offsetMinutes, displayEndMin: slot.displayEndMin + offsetMinutes };
    });
    shiftedHourSlots.set(offsetMinutes, shifted);
    return shifted;
};

/** Same slot identity for cards and timetable, with nominal labels kept out of clock calculations. */
export const getTimetableDisplayRange = (
    startMin: number, endMin: number, clock?: Pick<TimetableClockPolicy, 'offsetMinutes'> | number | null,
): { startMin: number; endMin: number } => {
    const slots = getHourSlots(clock);
    return { startMin: slots.find(slot => slot.startMin === startMin)?.displayStartMin ?? startMin,
        endMin: slots.find(slot => slot.endMin === endMin)?.displayEndMin ?? endMin };
};

/** Jours ouvrés affichés (lundi → samedi), valeurs en convention getDay() 0=dimanche. */
export const TIMETABLE_DAYS: { value: number; label: string }[] = [
    { value: 1, label: 'Lundi' },
    { value: 2, label: 'Mardi' },
    { value: 3, label: 'Mercredi' },
    { value: 4, label: 'Jeudi' },
    { value: 5, label: 'Vendredi' },
    { value: 6, label: 'Samedi' },
];

export const getTimetableEntry = (
    timetable: TimetableEntry[] | undefined,
    day: number,
    slot: number
): TimetableEntry | undefined => timetable?.find(e => e.day === day && e.slot === slot);

/** Pose ou retire une classe dans une case, renvoie la nouvelle grille. */
export const setTimetableEntry = (
    timetable: TimetableEntry[] | undefined,
    day: number,
    slot: number,
    classId: string | null
): TimetableEntry[] => {
    const rest = (timetable ?? []).filter(e => !(e.day === day && e.slot === slot));
    if (!classId) return rest;
    return [...rest, { day, slot, classId }];
};

/**
 * Deux créneaux forment-ils une continuité réelle (ex. 08h–09h puis 09h–10h) ?
 * La pause déjeuner (`lunchBefore`) brise la continuité : 11h–12h puis 14h–15h
 * restent deux séances distinctes.
 */
const areSlotsContiguous = (slotA: number, slotB: number): boolean => {
    const [a, b] = slotA <= slotB ? [slotA, slotB] : [slotB, slotA];
    if (b !== a + 1) return false;
    return !HOUR_SLOTS.find(s => s.index === b)?.lunchBefore;
};

/**
 * Nombre de séances CONTINUES formées par un ensemble de créneaux d'un même
 * jour pour une même classe : deux heures qui se suivent (sans pause déjeuner)
 * comptent pour UNE séance de 2 h, le prof ne saisit qu'une ligne datée dans
 * son cahier pour une telle séance, le moteur de retard ne doit donc en
 * attendre qu'une.
 */
const countContiguousSessions = (slots: number[]): number => {
    if (slots.length === 0) return 0;
    const sorted = uniq(slots).sort((a, b) => a - b);
    let sessions = 1;
    for (let i = 1; i < sorted.length; i++) {
        if (!areSlotsContiguous(sorted[i - 1], sorted[i])) sessions += 1;
    }
    return sessions;
};

/**
 * Dérive `schedules` (jours + nombre de séances/jour) à partir de la grille,
 * pour alimenter le moteur de retard sans changer son API.
 * Les créneaux consécutifs d'une même classe sont fusionnés en une seule séance.
 */
export const deriveSchedules = (timetable: TimetableEntry[] | undefined): ClassSchedule[] => {
    const byClass = new Map<string, Map<number, number[]>>();
    for (const entry of timetable ?? []) {
        if (!byClass.has(entry.classId)) byClass.set(entry.classId, new Map());
        const dayMap = byClass.get(entry.classId)!;
        if (!dayMap.has(entry.day)) dayMap.set(entry.day, []);
        dayMap.get(entry.day)!.push(entry.slot);
    }
    const schedules: ClassSchedule[] = [];
    for (const [classId, dayMap] of byClass) {
        const slots = Array.from(dayMap.entries()).map(([weekday, slotIndexes]) => ({
            weekday,
            sessions: countContiguousSessions(slotIndexes),
        }));
        if (slots.length > 0) schedules.push({ classId, slots });
    }
    return schedules;
};

/**
 * Séance continue d'un jour donné : bloc de créneaux contigus fusionnés
 * (une séance de 2 h = un seul bloc), avec ses heures réelles de début/fin.
 */
export interface SessionBlock {
    classId: string;
    day: number;
    startMin: number;
    endMin: number;
    /** durée du bloc en heures (2 = séance double) */
    hours: number;
}

/** Actual teaching time. Unlike pedagogical groups, a five-minute break
 * ends the active interval; adjacent slots with no gap still form one interval. */
export const getDayTeachingBlocks = (
    timetable: TimetableEntry[] | undefined,
    day: number,
    clock?: Pick<TimetableClockPolicy, 'offsetMinutes'> | number | null,
): SessionBlock[] => {
    const slots = getHourSlots(clock);
    const result: SessionBlock[] = [];
    for (const entry of [...(timetable ?? [])].filter(e => e.day === day).sort((a, b) => a.slot - b.slot)) {
        const slot = slots.find(s => s.index === entry.slot);
        if (!slot) continue;
        if (result.some(b => b.classId === entry.classId && b.startMin <= slot.startMin && b.endMin >= slot.endMin)) continue;
        const previous = result.find(b => b.classId === entry.classId && b.endMin === slot.startMin);
        if (previous) { previous.endMin = slot.endMin; previous.hours++; }
        else result.push({ classId: entry.classId, day, startMin: slot.startMin, endMin: slot.endMin, hours: 1 });
    }
    return result;
};

/**
 * Blocs de séances d'un jour donné, dans l'ordre chronologique, alimente les
 * rappels locaux de fin de séance (une seule alerte par bloc de 2 h, cohérent
 * avec la fusion appliquée au moteur de retard).
 */
export const getDaySessionBlocks = (
    timetable: TimetableEntry[] | undefined,
    day: number,
    clock?: Pick<TimetableClockPolicy, 'offsetMinutes'> | number | null,
): SessionBlock[] => {
    const hourSlots = getHourSlots(clock);
    const byClass = new Map<string, number[]>();
    for (const entry of timetable ?? []) {
        if (entry.day !== day) continue;
        if (!byClass.has(entry.classId)) byClass.set(entry.classId, []);
        byClass.get(entry.classId)!.push(entry.slot);
    }
    const blocks: SessionBlock[] = [];
    for (const [classId, slots] of byClass) {
        const sorted = uniq(slots).sort((a, b) => a - b);
        let runStart = sorted[0];
        let prev = sorted[0];
        const flush = (endSlot: number): void => {
            const start = hourSlots.find(s => s.index === runStart);
            const end = hourSlots.find(s => s.index === endSlot);
            if (start && end) {
                blocks.push({ classId, day, startMin: start.startMin, endMin: end.endMin, hours: endSlot - runStart + 1 });
            }
        };
        for (let i = 1; i < sorted.length; i++) {
            if (!areSlotsContiguous(prev, sorted[i])) {
                flush(prev);
                runStart = sorted[i];
            }
            prev = sorted[i];
        }
        flush(prev);
    }
    return blocks.sort((a, b) => a.startMin - b.startMin);
};

/**
 * Position d'un créneau assigné dans sa séance continue, alimente le
 * regroupement visuel de la grille (cases soudées + badge « 2 h »).
 */
export interface SlotRunInfo {
    classId: string;
    isStart: boolean;
    isEnd: boolean;
    /** durée totale de la séance continue, en heures */
    hours: number;
}

/**
 * Pour un jour donné, associe chaque créneau assigné à sa séance continue
 * (mêmes règles de contiguïté que le moteur de retard : même classe, créneaux
 * consécutifs, pause déjeuner exclue). La grille de saisie s'en sert pour
 * afficher les blocs fusionnés exactement comme le calcul les compte -
 * ce que le prof voit est ce que le moteur mesure.
 */
export const getDaySlotRuns = (
    timetable: TimetableEntry[] | undefined,
    day: number
): Map<number, SlotRunInfo> => {
    const classBySlot = new Map<number, string>();
    for (const entry of timetable ?? []) {
        if (entry.day === day) classBySlot.set(entry.slot, entry.classId);
    }
    const runs = new Map<number, SlotRunInfo>();
    let run: number[] = [];
    let runClass: string | null = null;

    const flush = (): void => {
        const classId = runClass;
        if (!classId) return;
        run.forEach((slot, i) => {
            runs.set(slot, {
                classId,
                isStart: i === 0,
                isEnd: i === run.length - 1,
                hours: run.length,
            });
        });
        run = [];
        runClass = null;
    };

    let prevSlot: number | null = null;
    for (const { index: slot } of HOUR_SLOTS) {
        const classId = classBySlot.get(slot);
        const continues =
            classId !== undefined &&
            classId === runClass &&
            prevSlot !== null &&
            areSlotsContiguous(prevSlot, slot);
        if (!continues) flush();
        if (classId !== undefined) {
            if (run.length === 0) runClass = classId;
            run.push(slot);
        }
        prevSlot = slot;
    }
    flush();
    return runs;
};

/**
 * `schedules` effectifs d'une configuration : toujours re-dérivés de la grille
 * quand elle existe (source de vérité, règle de dérivation évolutive) ; les
 * `schedules` hérités saisis sans grille sont conservés tels quels.
 */
export const effectiveSchedules = (
    config: { timetable?: TimetableEntry[]; schedules?: ClassSchedule[] }
): ClassSchedule[] =>
    (config.timetable?.length ?? 0) > 0 ? deriveSchedules(config.timetable) : (config.schedules ?? []);
