import { AppConfig, AppLocale, ClassInfo } from '../../types/index.js';
import { formatLocalizedClassDisplayName } from '../classes/levels/class-levels.js';
import {
    HolidayCalendar,
    getEffectiveSchoolYear,
    getBundledCalendar,
    isWithinKnownSchoolYear,
    isWeeklyRestDay,
    localizeCalendarName,
} from './calendar.js';
import { translateLocaleMessage } from '../../i18n/messages.js';
import { dateTimeFormat } from '../../lib/formatters.js';
import {
    getClassExamsOn,
    getClassTeachingEnd,
    getOfficialStudentEventsFile,
    type OfficialStudentEventsFile,
} from '../evaluations/officialStudentEvents.js';

/**
 * Moteur de validation intelligente des dates de séance.
 *
 * Quand le prof affecte une date à un contenu, on croise cette date avec :
 *  1. son EMPLOI DU TEMPS  → enseigne-t-il cette classe ce jour-là ?
 *  2. les JOURS FÉRIÉS     → « c'est l'Aïd al-Fitr ce jour-là »
 *  3. les VACANCES         → « c'est les vacances de printemps »
 *  4. ses ABSENCES         → « vous étiez en congé maladie à cette date »
 *  5. l'ANNÉE SCOLAIRE     → date hors année scolaire
 *  6. le BULLETIN OFFICIEL → cours terminés pour ce niveau, jour d'examen officiel
 *     (mêmes données que le calendrier des échéances, aucune règle dupliquée)
 *
 * Les avertissements sont NON bloquants : le prof reste maître (rattrapage,
 * séance exceptionnelle...), mais il est prévenu immédiatement.
 */

type DateWarningType = 'invalid' | 'weekly-rest' | 'not-scheduled' | 'holiday' | 'vacation' | 'absence' | 'out-of-year' | 'study-ended' | 'official-exam' | 'out-of-order' | 'evaluation-conflict';

export interface DateWarning {
    type: DateWarningType;
    message: string;
    blocking?: boolean;
}

/**
 * Une séance passée est un fait historique : l'emploi du temps actuel ne la
 * remet pas en cause. Seules les dates du jour ou à venir sont alertables,
 * sinon modifier son emploi du temps repeindrait rétroactivement d'anciennes
 * séances. La validation de saisie, elle, reste toujours active.
 */
const isActionableSessionDate = (iso: string, todayIso: string): boolean =>
    !!iso && !!todayIso && iso.slice(0, 10) >= todayIso.slice(0, 10);

/**
 * Alertes de planification : elles dépendent de la grille horaire ou du
 * bulletin, qui ont pu changer depuis l'affectation de la date. Sur une séance
 * passée elles seraient des faux positifs rétroactifs.
 */
const PLANNING_ONLY_WARNINGS: ReadonlySet<DateWarningType> = new Set(['not-scheduled', 'study-ended', 'official-exam']);

/**
 * Avertissements affichables.
 *
 * Une séance passée n'est plus modifiable : ses alertes de planification
 * (emploi du temps, fin des cours, jour d'examen) sont donc neutralisées.
 *
 * Toutes les autres alertes restent affichées, y compris sur le passé : férié,
 * vacances, absence justifiée, date invalide, hors année. Ce sont des faits
 * rattachés à la date elle-même, indépendants de tout changement d'horaire.
 */
export const toDisplayWarnings = (warnings: DateWarning[], iso: string, todayIso: string): DateWarning[] =>
    isActionableSessionDate(iso, todayIso)
        ? warnings
        : warnings.filter(warning => !PLANNING_ONLY_WARNINGS.has(warning.type));

const getWeekday = (iso: string): number => {
    const [y, m, d] = iso.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
};

const WEEKDAY_FORMAT: Intl.DateTimeFormatOptions = { weekday: 'long', timeZone: 'UTC' };
const TEACHING_END_FORMAT: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'long', timeZone: 'UTC' };

/** A validator belongs to one immutable class/settings snapshot. Cells share
 * results; a refreshed official calendar invalidates them even between renders. */
export const createSessionDateValidator = (
    classInfo: Parameters<typeof validateSessionDate>[1],
    config: Parameters<typeof validateSessionDate>[2],
    locale: AppLocale = 'fr',
) => {
    const results = new Map<string, DateWarning[]>();
    let calendar = getBundledCalendar();
    let events = getOfficialStudentEventsFile();
    return (date: string): DateWarning[] => {
        const currentCalendar = getBundledCalendar();
        const currentEvents = getOfficialStudentEventsFile();
        if (calendar !== currentCalendar || events !== currentEvents) {
            results.clear();
            calendar = currentCalendar;
            events = currentEvents;
        }
        const key = (date || '').slice(0, 10);
        const cached = results.get(key);
        if (cached) return cached;
        const warnings = validateSessionDate(date, classInfo, config, locale, calendar, events);
        if (results.size >= 512) results.clear();
        results.set(key, warnings);
        return warnings;
    };
};

export const validateSessionDate = (
    date: string,
    classInfo: Pick<ClassInfo, 'id' | 'name'> & Partial<Pick<ClassInfo, 'cycle' | 'subject'>>,
    config: Pick<AppConfig, 'schedules' | 'absences' | 'schoolYearStart'>,
    locale: AppLocale = 'fr',
    calendar: HolidayCalendar = getBundledCalendar(),
    officialEvents: OfficialStudentEventsFile = getOfficialStudentEventsFile(),
): DateWarning[] => {
    const t = (key: string, values?: Record<string, string | number>) => translateLocaleMessage(locale, key, values);
    const warnings: DateWarning[] = [];
    const iso = (date || '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return warnings;
    const [year, month, day] = iso.split('-').map(Number);
    const parsed = new Date(Date.UTC(year, month - 1, day));
    if (parsed.getUTCFullYear() !== year || parsed.getUTCMonth() !== month - 1 || parsed.getUTCDate() !== day) {
        return [{ type: 'invalid', message: t('dateWarning.invalid') }];
    }

    // Le dimanche est signalé même sans horaire (ou avec un ancien horaire
    // importé le dimanche). L'exception reste confirmable par le professeur.
    const weeklyRest = isWeeklyRestDay(iso);
    if (weeklyRest) warnings.push({ type: 'weekly-rest', message: t('dateWarning.weeklyRest') });

    // 1. Emploi du temps : le prof enseigne-t-il cette classe ce jour-là ?
    // Évite de répéter « pas de cours prévu » pour ce même jour de repos.
    const schedule = config.schedules?.find(s => s.classId === classInfo.id);
    if (!weeklyRest && schedule && schedule.slots.length > 0) {
        const weekday = getWeekday(iso);
        if (!schedule.slots.some(slot => slot.weekday === weekday)) {
            warnings.push({
                type: 'not-scheduled',
                message: t('dateWarning.notScheduled', {
                    className: formatLocalizedClassDisplayName(classInfo.name, locale),
                    weekday: dateTimeFormat(locale, WEEKDAY_FORMAT).format(parsed),
                }),
            });
        }
    }

    // 2. Jour férié
    const ferie = calendar.joursFeries.find(f => f.date === iso);
    if (ferie) {
        warnings.push({
            type: 'holiday',
            message: t('dateWarning.holiday', {
                name: localizeCalendarName(ferie.nom, locale),
                estimate: ferie.approximatif ? t('dateWarning.estimated') : '',
            }),
        });
    }

    // 3. Vacances scolaires
    const vacance = calendar.vacances.find(v => iso >= v.debut && iso <= v.fin);
    if (vacance) {
        warnings.push({
            type: 'vacation',
            message: t('dateWarning.vacation', { name: localizeCalendarName(vacance.nom, locale) }),
        });
    }

    // 4. Absence justifiée (certificat de maladie, congé...)
    const absence = config.absences?.find(a => iso >= a.debut && iso <= a.fin);
    if (absence) {
        warnings.push({
            type: 'absence',
            message: t('dateWarning.absence', { reason: absence.motif ? ` (${absence.motif})` : '' }),
        });
    }

    // 5. Si le professeur a choisi sa rentrée, elle devient la référence
    // stricte. Sinon, on conserve la validation multi-années du calendrier.
    const selectedYear = config.schoolYearStart
        ? getEffectiveSchoolYear(calendar, config.schoolYearStart, iso)
        : null;
    const isInSchoolYear = selectedYear
        ? iso >= selectedYear.debut && iso <= selectedYear.fin
        : isWithinKnownSchoolYear(calendar, iso);
    if (!isInSchoolYear) {
        warnings.push({
            type: 'out-of-year',
            message: selectedYear
                ? t('dateWarning.outOfYear', { year: selectedYear.libelle })
                : t('dateWarning.outOfKnownYears'),
        });
    }

    // 6. Bulletin officiel : le niveau n'a plus cours, ou passe une épreuve ce jour-là.
    // Les classes de l'enseignant sont rapprochées du bulletin par niveau (et matière).
    const level = { name: classInfo.name, cycle: classInfo.cycle, subject: classInfo.subject ?? '' };
    const teachingEnd = isInSchoolYear
        ? getClassTeachingEnd(level, getEffectiveSchoolYear(calendar, config.schoolYearStart, iso), officialEvents)
        : null;
    if (teachingEnd && iso > teachingEnd && !vacance) {
        warnings.push({
            type: 'study-ended',
            message: t('dateWarning.studyEnded', { date: dateTimeFormat(locale, TEACHING_END_FORMAT).format(new Date(`${teachingEnd}T00:00:00Z`)) }),
        });
    }
    if (isInSchoolYear && getClassExamsOn(level, iso, officialEvents).length > 0) {
        warnings.push({ type: 'official-exam', message: t('dateWarning.officialExam') });
    }

    return warnings;
};
