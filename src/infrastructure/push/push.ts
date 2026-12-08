import type { AppLocale } from '../../types';
import { apiFetch } from '../../platform/apiFetch';
import { readStorageItem, removeStorageItem, writeStorageItem } from '../storage/safeStorage';

export interface PushNotificationState {
    permission: NotificationPermission | 'unsupported';
    subscribed: boolean;
    serverRegistered: boolean | null;
    remoteAvailable?: boolean;
    reason?: string;
}

const CLEANUP_PENDING_KEY = 'cdt_push_cleanup_pending_v1';

export function pushSupported(): boolean {
    return typeof window !== 'undefined' && 'Notification' in window;
}

export function isIOSDevice(): boolean {
    if (typeof navigator === 'undefined') return false;
    const ua = navigator.userAgent || '';
    return /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

export function isStandalone(): boolean {
    if (typeof window === 'undefined') return false;
    return (
        window.matchMedia?.('(display-mode: standalone)').matches === true ||
        (navigator as Navigator & { standalone?: boolean }).standalone === true
    );
}

export function notificationsActive(state: PushNotificationState): boolean {
    return state.permission === 'granted';
}

export function hasPendingPushCleanup(): boolean {
    return readStorageItem(CLEANUP_PENDING_KEY) === '1';
}

export async function getPushNotificationState(): Promise<PushNotificationState> {
    if (!pushSupported()) {
        return {
            permission: 'unsupported',
            subscribed: false,
            serverRegistered: null,
            remoteAvailable: false,
        };
    }

    const permission = Notification.permission;
    let subscribed = false;
    let serverRegistered: boolean | null = null;
    let remoteAvailable = false;

    try {
        if ('serviceWorker' in navigator) {
            const registration = await navigator.serviceWorker.getRegistration();
            const sub = await registration?.pushManager?.getSubscription();
            subscribed = Boolean(sub);
        }
    } catch {
        subscribed = false;
    }

    try {
        const response = await apiFetch('/api/notify?action=status', { credentials: 'same-origin' });
        if (response.ok) {
            const data = (await response.json()) as { configured?: boolean; registered?: boolean };
            remoteAvailable = Boolean(data.configured);
            serverRegistered = typeof data.registered === 'boolean' ? data.registered : false;
        }
    } catch {
        serverRegistered = null;
    }

    return {
        permission,
        subscribed,
        serverRegistered,
        remoteAvailable,
    };
}

export async function activateNativeNotifications(): Promise<PushNotificationState> {
    if (!pushSupported()) {
        return {
            permission: 'unsupported',
            subscribed: false,
            serverRegistered: null,
            remoteAvailable: false,
            reason: 'unsupported',
        };
    }

    try {
        const permission = await Notification.requestPermission();
        if (permission !== 'granted') {
            return {
                permission,
                subscribed: false,
                serverRegistered: null,
                remoteAvailable: false,
                reason: permission === 'denied' ? 'denied' : 'dismissed',
            };
        }
        removeStorageItem(CLEANUP_PENDING_KEY);
        return await getPushNotificationState();
    } catch {
        return {
            permission: Notification.permission,
            subscribed: false,
            serverRegistered: null,
            remoteAvailable: false,
            reason: 'unexpected',
        };
    }
}

export async function unsubscribeFromPush(): Promise<{
    ok: boolean;
    localUnsubscribed: boolean;
    serverUnregistered: boolean;
}> {
    let localUnsubscribed = true;
    let serverUnregistered = true;

    try {
        if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
            const registration = await navigator.serviceWorker.getRegistration();
            const sub = await registration?.pushManager?.getSubscription();
            if (sub) {
                localUnsubscribed = await sub.unsubscribe();
            }
        }
    } catch {
        localUnsubscribed = false;
    }

    try {
        const response = await apiFetch('/api/notify', {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'unsubscribe' }),
        });
        serverUnregistered = response.ok || response.status === 404 || response.status === 503;
    } catch {
        serverUnregistered = false;
    }

    if (localUnsubscribed && !serverUnregistered) {
        writeStorageItem(CLEANUP_PENDING_KEY, '1');
    } else if (serverUnregistered) {
        removeStorageItem(CLEANUP_PENDING_KEY);
    }

    return {
        ok: localUnsubscribed && serverUnregistered,
        localUnsubscribed,
        serverUnregistered,
    };
}

export async function sendTestNotification(): Promise<{ ok: boolean; sent: number }> {
    if (pushSupported() && Notification.permission === 'granted') {
        try {
            new Notification('Mon cahier de textes', {
                body: 'Les rappels de séance sont actifs sur cet appareil.',
                tag: 'cdt-test-notification',
            });
            return { ok: true, sent: 1 };
        } catch {
            // Fall through to server test
        }
    }
    try {
        const response = await apiFetch('/api/notify', {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'test' }),
        });
        if (!response.ok) return { ok: false, sent: 0 };
        const data = (await response.json()) as { sent?: number };
        const sent = typeof data.sent === 'number' ? data.sent : 1;
        return { ok: sent > 0, sent };
    } catch {
        return { ok: false, sent: 0 };
    }
}

export async function showLocalNotification(
    title: string,
    body: string,
    tag: string,
    url: string,
    _kind: 'session-reminder' | 'missing-date',
    vibrate: boolean,
    isFresh: () => boolean,
    _locale: AppLocale = 'ar',
): Promise<boolean> {
    if (!isFresh() || !pushSupported() || Notification.permission !== 'granted') {
        return false;
    }
    try {
        if ('serviceWorker' in navigator) {
            const registration = await navigator.serviceWorker.getRegistration();
            if (registration?.showNotification) {
                await registration.showNotification(title, {
                    body,
                    tag,
                    data: { url },
                });
                if (vibrate) {
                    try { navigator.vibrate?.([180, 80, 180]); } catch { /* unsupported */ }
                }
                return true;
            }
        }
        const notification = new Notification(title, { body, tag });
        notification.onclick = () => {
            window.focus();
            if (url.startsWith('/#')) {
                window.location.hash = url.slice(2);
            }
        };
        if (vibrate) {
            try { navigator.vibrate?.([180, 80, 180]); } catch { /* unsupported */ }
        }
        return true;
    } catch {
        return false;
    }
}
