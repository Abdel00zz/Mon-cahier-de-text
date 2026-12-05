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

/** Quand tout va bien : le rythme réel et la fin projetée, une information utile plutôt qu'un simple « rien à signaler ». */
export function readyPaceDetail(name: string, pace: NonNullable<Extract<ClassGuidance, { step: 'ready' }>['pace']>, locale: AppLocale): string {
  const rate = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(pace.itemsPerSession);
  const n = (value: number) => new Intl.NumberFormat(locale).format(value);
  const day = (iso: string) => new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(`${iso}T12:00:00Z`));
  if (pace.projectedFinish) {
    return locale === 'ar'
      ? `الإيقاع الفعلي لقسم ${name}: ${rate} محتوى في الحصة؛ بهذا الإيقاع يكتمل البرنامج حوالي ${day(pace.projectedFinish)}، قبل نهاية الدروس (${day(pace.teachingEnd)}).`
      : locale === 'en'
      ? `Real pace for ${name}: ${rate} items per session; at this pace the programme ends around ${day(pace.projectedFinish)}, before classes end (${day(pace.teachingEnd)}).`
      : `Rythme réel de ${name} : ${rate} contenu par séance ; à ce rythme, le programme sera bouclé vers le ${day(pace.projectedFinish)}, avant la fin des cours (${day(pace.teachingEnd)}).`;
  }
  return locale === 'ar'
    ? `الإيقاع الفعلي لقسم ${name}: ${rate} محتوى في الحصة، وهو قريب من ${n(pace.availableSessions)} حصة متبقية حتى ${day(pace.teachingEnd)}.`
    : locale === 'en'
    ? `Real pace for ${name}: ${rate} items per session, close to the ${n(pace.availableSessions)} sessions left until ${day(pace.teachingEnd)}.`
    : `Rythme réel de ${name} : ${rate} contenu par séance, en phase avec les ${n(pace.availableSessions)} séances restantes jusqu’au ${day(pace.teachingEnd)}.`;
}
