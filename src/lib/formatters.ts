const dateTimeCache = new Map<string, Intl.DateTimeFormat>();
const numberCache = new Map<string, Intl.NumberFormat>();

export function dateTimeFormat(
  locale: string | string[] = 'fr-FR',
  options?: Intl.DateTimeFormatOptions,
): Intl.DateTimeFormat {
  const key = `${Array.isArray(locale) ? locale.join(',') : locale}:${JSON.stringify(options ?? {})}`;
  let formatter = dateTimeCache.get(key);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(locale, options);
    dateTimeCache.set(key, formatter);
  }
  return formatter;
}

export function numberFormat(
  locale: string | string[] = 'fr-FR',
  options?: Intl.NumberFormatOptions,
): Intl.NumberFormat {
  const key = `${Array.isArray(locale) ? locale.join(',') : locale}:${JSON.stringify(options ?? {})}`;
  let formatter = numberCache.get(key);
  if (!formatter) {
    formatter = new Intl.NumberFormat(locale, options);
    numberCache.set(key, formatter);
  }
  return formatter;
}
