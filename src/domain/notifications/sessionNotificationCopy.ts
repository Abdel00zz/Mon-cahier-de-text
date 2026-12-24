import { uniq } from 'es-toolkit';
import type { AppLocale, ClassInfo } from '../../types/index.js';
import { formatLocalizedClassDisplayName } from '../../constants/class-levels.js';
import { classIdentityFor } from '../classes/classIdentity.js';
import { scheduleClassLabel } from '../classes/classAbbreviation.js';
import { bidiIsolate } from '../../lib/text/textDirection.js';
import { messages as ar } from '../../i18n/messages/ar/sessionAlert.js';
import { messages as en } from '../../i18n/messages/en/sessionAlert.js';
import { messages as fr } from '../../i18n/messages/fr/sessionAlert.js';
import { conciseNotificationText } from './notificationPresentation.js';

/** Seuls ces textes sont chargés : le serveur compose les mêmes rappels sans embarquer toutes les traductions. */
const MESSAGES: Record<AppLocale, Record<string, string>> = { ar, en, fr };

/** Same wording and class identity in the application and in the reminders pushed by the server. */
export function sessionNotificationCopy(kind: 'end' | 'missing', classIds: readonly string[],
  classes: readonly ClassInfo[], locale: AppLocale, minutes = 5): { title: string; body: string } {
  const t = (key: string, values: Record<string, string | number> = {}) => (MESSAGES[locale][key] ?? fr[key])
    .replace(/\{(\w+)\}/g, (_, token: string) => String(values[token] ?? ''));
  const ids = uniq(classIds);
  const labels = ids.slice(0, 2).map(id => {
    const name = classes.find(item => item.id === id)?.name?.trim();
    if (!name) return bidiIsolate(t('sessionAlert.classFallback'));
    const identity = classIdentityFor(name, locale);
    const budget = ids.length > 1 ? 32 : 48;
    const fullName = formatLocalizedClassDisplayName(name, locale);
    const label = Array.from(fullName).length > budget && (identity.tierKey || identity.streamCode)
      ? scheduleClassLabel(identity, locale) : fullName;
    // Keep the group at the end even when a long custom branch must be shortened.
    const group = identity.group ?? label.match(/(?:groupe?|فوج|الفوج)\s+([0-9٠-٩۰-۹]{1,2}|[A-Za-z])$/iu)?.[1];
    const suffix = group && label.endsWith(group) ? ` ${group}` : '';
    const base = suffix ? label.slice(0, -group!.length).trimEnd() : label;
    return bidiIsolate(conciseNotificationText(base, budget - suffix.length) + suffix);
  });
  const names = (labels.join(locale === 'ar' ? ' و' : locale === 'en' ? ' and ' : ' et ')
    || t('sessionAlert.classFallback')) + (ids.length > 2 ? t(ids.length === 3 ? 'sessionAlert.otherClass' : 'sessionAlert.otherClasses', { count: ids.length - 2 }) : '');
  return {
    title: t(kind === 'end' ? 'sessionAlert.endSoonTitle' : 'sessionAlert.missingDateTitle', { minutes }),
    body: conciseNotificationText(kind === 'end'
      ? t('sessionAlert.endSoonBody', { classes: names })
      : t(ids.length > 1 ? 'sessionAlert.missingDateMany' : 'sessionAlert.missingDateOne', { classes: names, className: names, count: ids.length }), 180),
  };
}
