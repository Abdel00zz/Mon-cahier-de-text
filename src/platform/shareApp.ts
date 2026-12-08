import type { AppLocale } from '../types';

export async function shareApp(locale: AppLocale): Promise<'shared' | 'copied' | 'cancelled'> {
  if (typeof window === 'undefined') return 'cancelled';
  const url = window.location.origin;
  const title = locale === 'ar' ? 'دفتر نصوصي' : 'Mon cahier de textes';
  const text = locale === 'ar'
    ? 'تطبيق دفتر النصوص للأستاذ'
    : 'Mon cahier de textes enseignant';

  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({ title, text, url });
      return 'shared';
    } catch {
      return 'cancelled';
    }
  }

  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(url);
      return 'copied';
    } catch {
      return 'cancelled';
    }
  }
  return 'cancelled';
}
