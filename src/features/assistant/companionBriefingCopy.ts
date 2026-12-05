import type { AppLocale } from '../../types';
import type { CompanionBriefing } from '../../domain/assistant/companionBrain';
import type { CompanionMessage } from './companionMessage';
import { companionClassName } from './companionClassName';

/**
 * Le point du jour enrichit le message calme avec des repères réels (rythme,
 * fin projetée, cahiers relus). Il change avec les données de l'enseignant :
 * jamais une phrase figée répétée à chaque ouverture.
 */
export function withBriefing(message: CompanionMessage, briefing: CompanionBriefing, locale: AppLocale): CompanionMessage {
  const tr = (fr: string, ar: string, en: string) => (locale === 'ar' ? ar : locale === 'en' ? en : fr);
  const n = (value: number, digits = 0) => new Intl.NumberFormat(locale, { maximumFractionDigits: digits }).format(value);
  const day = (iso: string) => new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(`${iso}T12:00:00Z`));
  const facts: { label: string; value: string }[] = [];
  const { pace } = briefing;
  // En séance prochaine, le rythme est un repère ; en état « prêt », il est déjà le message principal.
  if (pace && briefing.nextSession) {
    const name = companionClassName(pace.className, locale);
    facts.push({ label: tr(`Rythme · ${name}`, `الإيقاع · ${name}`, `Pace · ${name}`),
      value: tr(`${n(pace.itemsPerSession, 1)} contenu/séance`, `${n(pace.itemsPerSession, 1)} محتوى/حصة`, `${n(pace.itemsPerSession, 1)} items/session`) });
    facts.push(pace.projectedFinish
      ? { label: tr('Programme bouclé', 'اكتمال البرنامج', 'Programme done'), value: tr(`vers le ${day(pace.projectedFinish)}`, `حوالي ${day(pace.projectedFinish)}`, `around ${day(pace.projectedFinish)}`) }
      : { label: tr('Séances restantes', 'الحصص المتبقية', 'Sessions left'), value: tr(`${n(pace.availableSessions)} jusqu’au ${day(pace.teachingEnd)}`,
          `${n(pace.availableSessions)} حتى ${day(pace.teachingEnd)}`, `${n(pace.availableSessions)} until ${day(pace.teachingEnd)}`) });
  }
  if (briefing.checkedClasses > 0) {
    facts.push({ label: tr('Cahiers relus', 'دفاتر تمّت مراجعتها', 'Notebooks checked'),
      value: tr(`${n(briefing.checkedClasses)} · rien à corriger`, `${n(briefing.checkedClasses)} · لا شيء للتصحيح`, `${n(briefing.checkedClasses)} · nothing to fix`) });
  }
  return facts.length ? { ...message, facts } : message;
}
