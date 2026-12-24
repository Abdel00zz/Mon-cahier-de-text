import { translateLocaleMessage } from '../../i18n/messages';
/*
 * Notifications de la PWA :
 *  - rappels de séance LOCAUX, affichés par le service worker tant que la page vit,
 *    et envoyés par le serveur page fermée si un planificateur est branché ;
 *  - messages de la direction par Web Push standard (VAPID), application
 *    fermée comprise, sur Android, ordinateur et iPhone/iPad installés
 *    (voir platform/webPush.ts).
 */

import type { PushNotificationKind } from '../../domain/notifications/notificationTypes';
import type { AppLocale } from '../../types';
import { notificationPresentation } from '../../domain/notifications/notificationPresentation';
import { readWorkspaceScope } from '../storage/accountWorkspace';
import { clearInboxBadge, enableInboxBadge } from './appBadge';
import { pendingNativePushCleanup } from './nativePushCleanup';

export const NOTIFICATION_STATE_EVENT = 'cdt-notification-state-change';

function emitNotificationStateChange(): void {
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
        try {
            window.dispatchEvent(new Event(NOTIFICATION_STATE_EVENT));
        } catch {
            // Ignore in synthetic test environments
        }
    }
}

export const pushSupported = (): boolean =>
    (typeof window !== 'undefined' &&
    (window.isSecureContext || window.location?.hostname === 'localhost' || window.location?.hostname === '127.0.0.1') &&
    'Notification' in window &&
    'serviceWorker' in navigator);

/** iOS n'expose les notifications que depuis une page installée sur l'écran d'accueil. */
export const isStandalone = (): boolean =>
    typeof window !== 'undefined' &&
    (window.matchMedia?.('(display-mode: standalone)').matches ||
        window.matchMedia?.('(display-mode: fullscreen)').matches ||
        (navigator as unknown as { standalone?: boolean }).standalone === true);

/** Inclut iPadOS lorsqu'il se présente comme un Mac avec écran tactile. */
export const isIOSDevice = (): boolean =>
    typeof navigator !== 'undefined' &&
    (/iphone|ipad|ipod/i.test(navigator.userAgent) ||
        (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));

export interface PushNotificationState {
    permission: NotificationPermission | 'unsupported';
    /** Abonnement Web Push présent sur cet appareil (messages application fermée). */
    subscribed: boolean;
    /** null signifie que le serveur n'a pas pu être interrogé avec certitude. */
    serverRegistered: boolean | null;
    /** true = le serveur et le navigateur permettent la livraison application fermée. */
    remoteAvailable?: boolean;
    /** Les rappels de séance arrivent aussi application fermée. */
    remoteReminders?: boolean;
    reason?: NotificationActivationReason;
}

export type NativeNotificationActivation = PushNotificationState;

type NotificationActivationReason =
    | 'unsupported'
    | 'iosInstallRequired'
    | 'permissionDenied'
    | 'permissionDismissed'
    | 'nativeUnavailable';

export interface PushUnsubscribeResult {
    ok: boolean;
    hadSubscription: boolean;
    serverUnregistered: boolean;
    localUnsubscribed: boolean;
}

export interface PushTestResult {
    ok: boolean;
    sent: number;
    /** Le serveur a joint l'appareil : les messages arriveront application fermée. */
    remote?: boolean;
}

/** Rappels locaux actifs : la permission système suffit, le push distant s'y ajoute. */
export const notificationsActive = (state: Pick<PushNotificationState, 'permission'>): boolean => state.permission === 'granted';

const readLocale = (): AppLocale => {
    try {
        const raw = localStorage.getItem('appConfig_v1');
        const locale = raw ? JSON.parse(raw).applicationLocale : undefined;
        return locale === 'fr' || locale === 'en' ? locale : 'ar';
    } catch { return 'ar'; }
};

/** Ne reste pas bloqué sur \`serviceWorker.ready\` lorsqu'aucun SW n'existe (DEV). */
const currentServiceWorkerRegistration = async (): Promise<ServiceWorkerRegistration | null> => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return null;
    return (await navigator.serviceWorker.getRegistration()) ?? null;
};

/**
 * Demande l'autorisation système. Indispensable aux rappels locaux : ce sont
 * eux qui affichent la notification dans le volet du téléphone.
 */
const requestNotificationPermission = async (): Promise<PushNotificationState> => {
    if (typeof window === 'undefined' || !('Notification' in window) || !('serviceWorker' in navigator)) {
        return { permission: 'unsupported', subscribed: false, serverRegistered: false, reason: 'unsupported' };
    }
    if (isIOSDevice() && !isStandalone()) {
        return { permission: Notification.permission, subscribed: false, serverRegistered: false, reason: 'iosInstallRequired' };
    }
    try {
        const permission = Notification.permission === 'default'
            ? await Notification.requestPermission()
            : Notification.permission;
        return {
            permission,
            subscribed: false,
            serverRegistered: null,
            remoteAvailable: false,
            reason: permission === 'granted' ? undefined : permission === 'denied' ? 'permissionDenied' : 'permissionDismissed',
        };
    } catch {
        return { permission: 'unsupported', subscribed: false, serverRegistered: false, reason: 'nativeUnavailable' };
    }
};

/** Autorisation système (geste explicite), puis abonnement Web Push si le serveur le permet. */
export const activateNativeNotifications = async (): Promise<NativeNotificationActivation> => {
    const permissionPromise = requestNotificationPermission();
    enableInboxBadge();
    const state = await permissionPromise;
    if (state.permission === 'granted') {
        const remote = await (await import('../../platform/webPush')).connectWebPush(readLocale(), { force: true });
        Object.assign(state, { subscribed: remote.registered === true, serverRegistered: remote.registered, remoteAvailable: remote.configured !== false && remote.available });
    }
    emitNotificationStateChange();
    return state;
};

/** Lit l'état réel sans jamais déclencher de demande d'autorisation. */
export const getPushNotificationState = async (): Promise<PushNotificationState> => {
    if (!pushSupported()) {
        return { permission: 'unsupported', subscribed: false, serverRegistered: false, reason: 'unsupported' };
    }
    const permission = Notification.permission;
    if (isIOSDevice() && !isStandalone()) {
        return { permission, subscribed: false, serverRegistered: false, reason: 'iosInstallRequired' };
    }
    if (permission !== 'granted') return { permission, subscribed: false, serverRegistered: false };
    const remote = await (await import('../../platform/webPush')).webRemoteState();
    return { permission, subscribed: remote.registered === true, serverRegistered: remote.registered, remoteAvailable: remote.configured !== false && remote.available,
        remoteReminders: remote.registered === true && remote.reminders === true };
};

export const unsubscribeFromPush = async (): Promise<PushUnsubscribeResult> => {
    const serverUnregistered = await (await import('../../platform/webPush')).disconnectWebPush().catch(() => false);
    await clearInboxBadge();
    emitNotificationStateChange();
    return { ok: serverUnregistered, hadSubscription: true, serverUnregistered, localUnsubscribed: true };
};

export const hasPendingPushCleanup = (): boolean =>
    pendingNativePushCleanup(readWorkspaceScope()?.owner ?? null).length > 0;

/**
 * Notification système LOCALE (sans serveur) via le service worker : visible
 * dans le volet de notifications du téléphone, tant que la page vit. Android
 * et iOS gèlent une page masquée après quelques minutes au plus : un rappel de
 * séance n'est donc garanti qu'application ouverte.
 * Silencieuse si la permission n'a pas été accordée : les couches vibration
 * et toast restent le signal de base.
 */
export const showLocalNotification = async (
    title: string,
    body: string,
    tag: string,
    url = '/',
    kind: PushNotificationKind = tag.includes('missing') ? 'missing-date' : 'session-reminder',
    vibration = true,
    isCurrent: () => boolean = () => true,
    locale?: AppLocale,
): Promise<boolean> => {
    try {
        if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return false;
        if (!('serviceWorker' in navigator)) return false;
        const registration = await currentServiceWorkerRegistration();
        if (!registration || !isCurrent()) return false;
        const presentation = notificationPresentation({ title, body, tag, url, kind, locale }, vibration);
        await registration.showNotification(presentation.title, presentation.options);
        return true;
    } catch {
        return false;
    }
};

/** « Il reste 5 minutes » n'a plus de sens une fois l'application ouverte ou la séance finie. */
export const closeEndReminders = async (): Promise<void> => {
    try {
        const shown = await (await currentServiceWorkerRegistration())?.getNotifications?.() ?? [];
        shown.filter(notification => notification.tag.startsWith('cdt-session-end-')).forEach(notification => notification.close());
    } catch { /* Volet inaccessible : sans conséquence. */ }
};

/** Test : un vrai push du serveur si l'appareil est inscrit, sinon une notification locale. */
export const sendTestNotification = async (): Promise<PushTestResult> => {
    const locale = readLocale();
    const remote = await (await import('../../platform/webPush')).testWebPush();
    if (remote?.ok) return { ...remote, remote: true };
    const title = translateLocaleMessage(locale, 'notifications.remindersTitle');
    const body = translateLocaleMessage(locale, 'notifications.nativeTestBody');
    const ok = await showLocalNotification(title, body, 'local-test', '/#/', 'test' as PushNotificationKind, true, () => true, locale);
    return { ok, sent: ok ? 1 : 0 };
};
