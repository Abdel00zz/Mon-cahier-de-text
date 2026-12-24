import type { AppLocale } from '../../types';

/** « lun. 7 sept. » dans une liste, « lundi 7 septembre » dans une phrase. */
export const companionDay = (date: string, locale: AppLocale, length: 'short' | 'long' = 'short'): string => new Intl.DateTimeFormat(locale, { weekday: length, day: 'numeric', month: length, timeZone: 'UTC' })
  .format(new Date(`${date}T12:00:00Z`));
