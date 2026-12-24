import type { AppLocale } from '../../types';
import type { ClassGuidance } from '../../domain/assistant/classGuidance';
import type { CompanionMessage } from './companionMessage';
import { bidiIsolate } from '../../lib/text/textDirection';
import { companionClassName } from './companionClassName';

/** Un chevauchement est signalé avec ce qu'il faut faire, jamais comme une faute. */
export function planningConflictMessage(guidance: Extract<ClassGuidance, { step: 'planning-conflict' }>, locale: AppLocale): CompanionMessage {
  const name = companionClassName(guidance.className, locale);
  const other = guidance.otherClassName ? companionClassName(guidance.otherClassName, locale) : '';
  const count = new Intl.NumberFormat(locale).format(guidance.count);
  const date = guidance.sampleDate && new Intl.DateTimeFormat(locale, { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })
    .format(new Date(`${guidance.sampleDate}T12:00:00Z`));
  const more = guidance.count > 1;
  const seance = guidance.at?.title ? `« ${bidiIsolate(guidance.at.title)} » est daté` : 'une séance est datée';
  const copy = {
    'timetable-overlap': locale === 'ar' ? {
      title: 'حصتان في الخانة نفسها', action: 'مراجعة استعمال الزمن', context: 'استعمال الزمن',
      detail: `قسم ${name} وقسم ${other} في الخانة نفسها (${count}). احتفظ بقسم واحد في كل خانة.`,
    } : locale === 'en' ? {
      title: 'Two classes, one slot', action: 'Review timetable', context: 'Timetable',
      detail: `${name} and ${other} share ${more ? `${count} slots` : 'a slot'}. Keep one class per slot.`,
    } : {
      title: 'Deux classes, un même créneau', action: 'Revoir l’emploi du temps', context: 'Emploi du temps',
      detail: `${name} et ${other} partagent ${more ? `${count} créneaux` : 'un créneau'}. Gardez une seule classe par créneau.`,
    },
    'assessment-unavailable': locale === 'ar' ? {
      title: 'فرض في يوم بلا حصة', action: 'مراجعة التواريخ', context: 'المراقبة المستمرة',
      detail: `فرض لقسم ${name} مبرمج يوم ${date}، وهو يوم عطلة أو بلا حصة مع هذا القسم.${more ? ` (${count})` : ''}`,
    } : locale === 'en' ? {
      title: 'A test on a day off', action: 'Review dates', context: 'Assessments',
      detail: `A test for ${name} is planned on ${date}, a day off or a day without this class.${more ? ` (${count} in total)` : ''}`,
    } : {
      title: 'Un devoir un jour sans cours', action: 'Revoir les dates', context: 'Contrôle continu',
      detail: `Un devoir de ${name} est prévu le ${date} : jour férié, vacances, absence ou jour sans cours avec cette classe.${more ? ` (${count} au total)` : ''}`,
    },
    'session-unavailable': locale === 'ar' ? {
      title: 'حصة مؤرخة في عطلة', action: 'مراجعة الحصص', context: 'تواريخ الدفتر',
      detail: `في دفتر قسم ${name} حصة مؤرخة يوم ${date}، وهو يوم عطلة أو غياب مصرّح به.${more ? ` (${count})` : ''}`,
    } : locale === 'en' ? {
      title: 'A session dated on a day off', action: 'Review sessions', context: 'Notebook dates',
      detail: `${name}: a session is dated ${date}, a holiday or declared absence.${more ? ` (${count} in total)` : ''}`,
    } : {
      title: 'Séance un jour sans cours', action: 'Vérifier les dates', context: 'Dates du cahier',
      detail: `Dans le cahier de ${name}, ${seance} du ${date} : jour férié, vacances ou absence déclarée.${more ? ` (${count} au total)` : ''}`,
    },
  }[guidance.conflictKind];
  return { id: `planning:${guidance.classId}:${guidance.conflictKind}`, ...copy, detailEmphasis: name,
    ...(guidance.at?.title ? { place: guidance.at.title } : {}) };
}
