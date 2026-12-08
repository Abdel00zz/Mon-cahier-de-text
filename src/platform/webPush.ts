import type { AppLocale } from '../types';

/**
 * Silent best-effort Web Push reconnection when returning online.
 * In local dev mode without a configured VAPID key, this is a safe no-op.
 */
export async function connectWebPush(_locale: AppLocale = 'ar'): Promise<void> {
    if (typeof window === 'undefined' || !('Notification' in window) || Notification.permission !== 'granted') {
        return;
    }
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
        return;
    }
    try {
        await navigator.serviceWorker.getRegistration();
    } catch {
        // Ignore in dev environments without SW
    }
}
