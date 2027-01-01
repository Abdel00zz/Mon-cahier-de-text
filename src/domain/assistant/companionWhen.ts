import { addDaysISO, getWeekday, isValidISODate } from '../calendar/calendar';
import { plainQuery, queryWords } from './queryWords';

/*
 * LE JOUR DEMANDÉ — « demain », « lundi prochain », « cette semaine »,
 * « 15 janvier », « غدا ». Une date fausse serait pire qu'aucune : tout ce qui
 * n'est pas reconnu avec certitude reste un mot ordinaire de la question.
 */
export interface AskedPeriod { from: string; to: string }
export interface AskedWhen { period: AskedPeriod; /** Mots qui disaient le jour : ils ne cherchent plus rien d'autre. */ words: ReadonlySet<string>; /** Écrit en chiffres : « 3/4 » est peut-être un exercice. */ numeric?: boolean }

const words = (value: string): readonly string[] => queryWords(value);
const WEEKDAYS: readonly (readonly string[])[] = [
  words('dimanche احد sunday'), words('lundi اثنين monday'), words('mardi ثلاثاء tuesday'), words('mercredi اربعاء wednesday'),
  words('jeudi خميس thursday'), words('vendredi جمعة friday'), words('samedi سبت saturday'),
];
const MONTHS: readonly (readonly string[])[] = [
  words('janvier يناير january'), words('fevrier فبراير february'), words('mars مارس march'), words('avril ابريل april'),
  words('mai ماي مايو may'), words('juin يونيو june'), words('juillet يوليوز يوليو july'), words('aout غشت اغسطس august'),
  words('septembre شتنبر سبتمبر september'), words('octobre اكتوبر october'), words('novembre نونبر نوفمبر november'), words('decembre دجنبر ديسمبر december'),
];
const TOMORROW = new Set(words('demain غدا غد الغد tomorrow'));
const AFTER = new Set(words('apres بعد after'));
const YESTERDAY = new Set(words('hier امس البارحة yesterday'));
const WEEK = new Set(words('semaine اسبوع week'));
const NEXT = new Set(words('prochain prochaine suivant suivante قادم قادمة مقبل مقبلة next'));
const TODAY = new Set(words("aujourd'hui اليوم today"));
/** Mots de liaison d'une date : « lundi matin », « la journée de mardi ». */
const AROUND = new Set([...words('jour journee matin matinee soir midi apres بعد صباح مساء يوم day morning afternoon after this هذا هذه cette'), ...NEXT]);

/** Mots du calendrier, pour reconnaître « mardy » ou « semiane ». */
export const WHEN_WORDS: readonly string[] = [...WEEKDAYS.flat(), ...MONTHS.flat(), ...TOMORROW, ...YESTERDAY, ...WEEK, ...TODAY].filter(word => word.length > 3);

/** Un jour sans année appartient à l'année scolaire en cours (bascule en août). */
function schoolDate(day: number, month: number, today: string): string | undefined {
  const [year, current] = today.split('-').map(Number);
  const start = current >= 8 ? year : year - 1;
  const iso = `${month >= 8 ? start : start + 1}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  return isValidISODate(iso) ? iso : undefined;
}

export function readWhen(query: string, today: string): AskedWhen | undefined {
  const asked = queryWords(query);
  const has = (set: ReadonlySet<string>) => asked.some(word => set.has(word));
  const found = (from: string, used: Iterable<string>, to = from, numeric = false): AskedWhen =>
    ({ period: { from, to }, words: new Set([...used, ...AROUND]), ...(numeric ? { numeric } : {}) });
  const week = (date: string, used: Iterable<string>, shift = 0) => {
    const weekday = getWeekday(date);
    // Le dimanche, la semaine qui compte est celle qui commence le lendemain.
    const monday = addDaysISO(date, weekday === 0 ? 1 : 1 - weekday + shift);
    return found(monday > today || shift || date !== today ? monday : today, [...used, ...WEEK], addDaysISO(monday, 5));
  };

  let date: AskedWhen | undefined;
  const slashed = plainQuery(query).match(/(?<![\d/.-])(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{4}))?(?![\d/.-])/);
  if (slashed) {
    const [, day, month, year] = slashed;
    const iso = year ? `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}` : schoolDate(Number(day), Number(month), today);
    if (iso && isValidISODate(iso)) date = found(iso, [day, month, ...(year ? [year] : []), ...WEEKDAYS.flat()], iso, true);
  }
  for (const [index, word] of asked.entries()) {
    const month = date ? -1 : MONTHS.findIndex(names => names.includes(word));
    if (month < 0) continue;
    // « 15 janvier » partout ; « January 15 » en anglais.
    const day = [asked[index - 1], asked[index + 1]].find(value => /^\d{1,2}(?:er|st|nd|rd|th)?$/.test(value ?? ''));
    const iso = day && schoolDate(Number.parseInt(day, 10), month + 1, today);
    if (iso) date = found(iso, [day, word, ...WEEKDAYS.flat()]);
  }
  if (date) return has(WEEK) ? week(date.period.from, date.words) : date;

  const tomorrow = asked.findIndex(word => TOMORROW.has(word));
  // « après-demain », mais pas « demain après-midi ».
  if (tomorrow >= 0) return found(addDaysISO(today, AFTER.has(asked[tomorrow - 1]) ? 2 : 1), TOMORROW);
  if (has(YESTERDAY)) return found(addDaysISO(today, -1), YESTERDAY);
  const weekday = WEEKDAYS.findIndex(names => asked.some(word => names.includes(word)));
  if (weekday >= 0) {
    if (has(WEEK) && has(NEXT)) return found(addDaysISO(week(today, [], getWeekday(today) ? 7 : 0).period.from, (weekday || 7) - 1), [...WEEKDAYS[weekday], ...WEEK]);
    const ahead = (weekday - getWeekday(today) + 7) % 7;
    return found(addDaysISO(today, ahead || (has(NEXT) ? 7 : 0)), WEEKDAYS[weekday]);
  }
  if (has(WEEK)) return week(today, [], has(NEXT) && getWeekday(today) !== 0 ? 7 : 0);
  return has(TODAY) ? found(today, TODAY) : undefined;
}
