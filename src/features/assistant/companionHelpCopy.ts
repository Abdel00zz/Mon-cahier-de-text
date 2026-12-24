import type { AppLocale } from '../../types';

const copy = {
  fr: { open: 'Comment faire ?', opening: 'Ouverture du guide…', retry: 'Réessayer', error: 'Le guide ne s’est pas ouvert. Réessayez ou revenez au cahier.', all: (n: string) => `Tout voir (${n})`, findings: (n: string) => `À vérifier : ${n}`, others: 'Aussi à vérifier', name: 'Votre compagnon', calm: 'À votre écoute', back: 'Retour au message' },
  ar: { open: 'كيف أفعل ذلك؟', opening: 'جارٍ فتح الدليل…', retry: 'إعادة المحاولة', error: 'تعذر فتح الدليل. أعد المحاولة أو عُد إلى الدفتر.', all: (n: string) => `عرض الكل (${n})`, findings: (n: string) => `للمراجعة: ${n}`, others: 'للمراجعة أيضاً', name: 'رفيقك', calm: 'في خدمتك', back: 'العودة إلى الرسالة' },
  en: { open: 'How does it work?', opening: 'Opening the guide…', retry: 'Try again', error: 'The guide could not open. Try again or return to the notebook.', all: (n: string) => `See all (${n})`, findings: (n: string) => `To review: ${n}`, others: 'Also to review', name: 'Your companion', calm: 'Here to help', back: 'Back to the message' },
} as const;

export const companionHelpCopy = (locale: AppLocale) => copy[locale];
