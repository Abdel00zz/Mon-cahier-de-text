import type { AppLocale } from '../types';

/**
 * Invitation envoyée à un collègue. Un message humain, court, sans prix ni
 * promesse commerciale : c'est l'enseignant qui recommande, pas l'app qui vend.
 */
const INVITATION: Record<AppLocale, { title: string; text: string }> = {
  fr: { title: 'Mon cahier de textes', text: 'J’utilise « Mon cahier de textes » pour tenir mes cahiers de textes et préparer mes séances. Tu peux l’essayer ici :' },
  ar: { title: 'Mon cahier de textes', text: 'أستعمل تطبيق «Mon cahier de textes» لتدبير دفاتر النصوص وتحضير حصصي. يمكنك تجربته من هنا:' },
  en: { title: 'Mon cahier de textes', text: 'I use “Mon cahier de textes” to keep my lesson notebooks and plan my lessons. You can try it here:' },
};

export interface ShareInvitation { title: string; text: string; url: string }

/** Le lien pointe vers l'accueil de l'app actuellement ouverte, sans identifiant ni suivi. */
export function shareInvitation(locale: AppLocale, origin: string): ShareInvitation {
  return { ...INVITATION[locale], url: `${origin.replace(/\/+$/u, '')}/` };
}
