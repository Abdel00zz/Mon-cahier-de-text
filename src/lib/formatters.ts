const MAX_FORMATTER_CACHE = 64;

const dateTimeCache = new Map<string, Intl.DateTimeFormat>();
const numberCache = new Map<string, Intl.NumberFormat>();

function resolveIntlLocale(locale: string): string {
  switch (locale) {
    case 'ar':
      return 'ar-MA';
    case 'en':
      return 'en-GB';
    case 'fr':
      return 'fr-MA';
    default:
      return locale || 'fr-MA';
  }
}

function optionsKey(locale: string, options?: Record<string, unknown>): string {
  if (!options) return locale;
  const entries = Object.keys(options)
    .sort()
    .map(key => `${key}:${String(options[key])}`);
  return `${locale}|${entries.join(',')}`;
}

export function dateTimeFormat(locale: string, options?: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const intlLocale = resolveIntlLocale(locale);
  const key = optionsKey(intlLocale, options as Record<string, unknown> | undefined);
  const cached = dateTimeCache.get(key);
  if (cached) return cached;

  const formatter = new Intl.DateTimeFormat(intlLocale, options);
  if (dateTimeCache.size >= MAX_FORMATTER_CACHE) {
    const firstKey = dateTimeCache.keys().next().value;
    if (firstKey !== undefined) dateTimeCache.delete(firstKey);
  }
  dateTimeCache.set(key, formatter);
  return formatter;
}

export function numberFormat(locale: string, options?: Intl.NumberFormatOptions): Intl.NumberFormat {
  const intlLocale = resolveIntlLocale(locale);
  const key = optionsKey(intlLocale, options as Record<string, unknown> | undefined);
  const cached = numberCache.get(key);
  if (cached) return cached;

  const formatter = new Intl.NumberFormat(intlLocale, options);
  if (numberCache.size >= MAX_FORMATTER_CACHE) {
    const firstKey = numberCache.keys().next().value;
    if (firstKey !== undefined) numberCache.delete(firstKey);
  }
  numberCache.set(key, formatter);
  return formatter;
}
