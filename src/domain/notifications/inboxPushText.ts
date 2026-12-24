import type { AppLocale } from '../../types/index.js';

/**
 * Textes des notifications envoyées par le serveur (Web Push de la PWA).
 * Le service worker n'a pas accès aux traductions de l'application : le
 * serveur compose donc le titre et le corps dans la langue de l'appareil.
 * Formulations reprises de l'ancienne application Android.
 */
export type InboxPushKind = 'admin' | 'test';

export function inboxPushText(locale: AppLocale, kind: InboxPushKind, count = 1): { title: string; body: string } {
  if (kind === 'test') {
    if (locale === 'ar') return { title: 'اختبار الإشعارات', body: 'وصلت رسالة الاختبار من الخادم إلى هذا الجهاز.' };
    if (locale === 'en') return { title: 'Notification test', body: 'The server test reached this device.' };
    return { title: 'Test de notification', body: 'Le test du serveur est arrivé sur cet appareil.' };
  }
  const unread = Math.max(1, Math.floor(count));
  if (locale === 'ar') {
    const body = unread === 1 ? 'لديك رسالة غير مقروءة. المس لقراءتها.'
      : unread === 2 ? 'لديك رسالتان غير مقروءتين. المس لقراءتهما.'
        : `لديك ${unread}${unread <= 10 ? ' رسائل غير مقروءة.' : ' رسالة غير مقروءة.'} المس لقراءتها.`;
    return { title: 'رسائل الإدارة', body };
  }
  if (locale === 'en') return { title: 'Messages from administration', body: `${unread} unread message${unread === 1 ? '. Tap to read it.' : 's. Tap to read them.'}` };
  return { title: 'Messages de l’administration', body: `${unread} message${unread === 1 ? ' non lu. Touchez pour le lire.' : 's non lus. Touchez pour les lire.'}` };
}
