import type { AppLocale } from '../../types';
import type { CompanionMessage } from './companionCopy';

/** Un constat sur la semaine de l'enseignant, puis une suggestion facultative. Jamais de prix. */
const COPY: Record<AppLocale, CompanionMessage> = {
  fr: {
    id: 'share', title: 'Recommander l’application à un collègue', context: 'Facultatif',
    detail: 'Vos cahiers sont à jour cette semaine. Si un collègue cherche un cahier de textes simple, vous pouvez lui envoyer le lien.',
    action: 'Envoyer le lien',
  },
  ar: {
    id: 'share', title: 'اقترح التطبيق على زميل', context: 'اختياري',
    detail: 'دفاترك محيّنة هذا الأسبوع. إذا كان أحد زملائك يبحث عن دفتر نصوص بسيط، يمكنك أن ترسل إليه الرابط.',
    action: 'إرسال الرابط',
  },
  en: {
    id: 'share', title: 'Recommend the app to a colleague', context: 'Optional',
    detail: 'Your notebooks are up to date this week. If a colleague is looking for a simple lesson notebook, you can send them the link.',
    action: 'Send the link',
  },
};

export const companionShareMessage = (locale: AppLocale): CompanionMessage => COPY[locale];
