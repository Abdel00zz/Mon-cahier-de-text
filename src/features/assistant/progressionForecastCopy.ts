import type { AppLocale } from '../../types';
import type { ClassGuidance } from '../../domain/assistant/classGuidance';
import type { CompanionMessage } from './companionMessage';
import { companionClassName } from './companionClassName';

/** Une projection, présentée comme telle : un ordre de grandeur et une piste, jamais un reproche. */
export function progressionForecastMessage(guidance: Extract<ClassGuidance, { step: 'progression-forecast' }>, locale: AppLocale): CompanionMessage {
  const name = companionClassName(guidance.className, locale);
  const n = (value: number) => new Intl.NumberFormat(locale).format(value);
  const end = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(`${guidance.teachingEnd}T12:00:00Z`));
  const copy = locale === 'ar' ? {
    title: 'إيقاع البرنامج', action: 'فتح الدفتر', context: 'توقّع التقدّم',
    detail: `بالإيقاع الحالي، يحتاج قسم ${name} إلى ${n(guidance.neededSessions)} حصة لإتمام البرنامج، ويتبقى ${n(guidance.availableSessions)} حتى ${end}. جمّع بعض المحتويات أو خفّف التمارين لربح ${n(guidance.shortfall)} حصة تقريباً.`,
  } : locale === 'en' ? {
    title: 'Programme pace', action: 'Open notebook', context: 'Progress forecast',
    detail: `At the current pace, ${name} needs about ${n(guidance.neededSessions)} sessions to finish the programme; ${n(guidance.availableSessions)} remain until ${end}. Grouping some items could save about ${n(guidance.shortfall)} sessions.`,
  } : {
    title: 'Rythme du programme', action: 'Ouvrir le cahier', context: 'Prévision de progression',
    detail: `Au rythme actuel, ${name} demande environ ${n(guidance.neededSessions)} séances pour finir le programme ; il en reste ${n(guidance.availableSessions)} jusqu’au ${end}. Regrouper quelques contenus ferait gagner environ ${n(guidance.shortfall)} séances.`,
  };
  return { id: `forecast:${guidance.classId}`, ...copy, detailEmphasis: name };
}
