import React from 'react';
import { isIOSDevice, isStandalone, notificationsActive, pushSupported, type PushNotificationState } from '@/infrastructure/push/push';
import { Button } from '@/components/ui/button';
import { StatusNotice } from '@/components/ui/status-notice';
import { useLocale } from '@/i18n/LocaleProvider';

type Translate = ReturnType<typeof useLocale>['t'];

/**
 * Carte d'activation des rappels push, le geste explicite qui remplace la
 * demande de permission autrefois noyée dans l'onboarding. États clairs :
 * non supporté · installation iOS requise · bloqué (navigateur) · activé ·
 * à activer. Tout en tokens du design system (aucune couleur en dur).
 */
export const PushActivationCard: React.FC<{
    state: PushNotificationState;
    checking: boolean;
    busy: boolean;
    onActivate: () => void;
    onDeactivate: () => void;
    onTest: () => void;
    t: Translate;
    supported?: boolean;
    iosNeedsInstall?: boolean;
}> = ({
    state,
    checking,
    busy,
    onActivate,
    onDeactivate,
    onTest,
    t,
    supported = pushSupported(),
    iosNeedsInstall = supported && isIOSDevice() && !isStandalone(),
}) => {
    const active = notificationsActive(state);
    const blocked = state.permission === 'denied';
    const unavailable = !supported || iosNeedsInstall;
    // Messages application fermée : serveur configuré mais cet appareil pas encore inscrit.
    const remotePending = active && state.serverRegistered !== true;
    const description = iosNeedsInstall ? t('notifications.pushIosInstall')
        : !supported ? t('notifications.pushUnsupported')
        : checking ? t('notifications.state.checking')
        : blocked ? t('notifications.permissionDenied')
        : active ? t('notifications.remindersActive')
        : t('notifications.remindersReady');
    const diagnostics = [
        [t('notifications.state.permission'), state.permission === 'granted'
            ? t('notifications.state.allowed')
            : state.permission === 'denied' ? t('notifications.state.blocked')
            : state.permission === 'unsupported' ? t('notifications.state.unavailable')
            : t('notifications.state.notAllowed')],
        [t('notifications.nativeRemote'), checking ? t('notifications.state.checking')
            : state.remoteAvailable === false ? t('notifications.state.unavailable')
            : state.serverRegistered === null ? t('notifications.state.unavailable')
            : state.serverRegistered ? t('notifications.state.registered') : t('notifications.nativeRemotePending')],
    ];
    return (
        <StatusNotice
            tone={blocked ? 'warning' : active ? 'success' : 'info'}
            title={t('notifications.remindersTitle')}
            description={description}
        >
            {!unavailable && !blocked && (
                <Button disabled={busy || checking} aria-busy={busy}
                    onClick={active ? onTest : onActivate}>
                    {busy ? t('common.loading') : active ? t('notifications.sendTest') : t('notifications.enableReminders')}
                </Button>
            )}
            {!unavailable && remotePending && state.remoteAvailable !== false && (
                <Button variant="outline" disabled={busy || checking} onClick={onActivate}>
                    {t('notifications.nativeConnectMessages')}
                </Button>
            )}
            {!unavailable && (active || (blocked && (state.subscribed || state.serverRegistered === true))) && (
                <Button variant="ghost" disabled={busy || checking} onClick={onDeactivate}>
                    {t('notifications.turnOff')}
                </Button>
            )}
            <details className="basis-full text-xs text-muted-foreground">
                <summary className="min-h-11 cursor-pointer rounded-lg py-3 font-medium focus-visible:outline-2 focus-visible:outline-primary">
                    {t('notifications.state.title')}
                </summary>
                <dl className="space-y-2 pb-2">
                    {diagnostics.map(([label, value]) => (
                        <div key={label} className="flex flex-wrap justify-between gap-x-4 gap-y-1">
                            <dt>{label}</dt><dd className="font-medium text-foreground">{value}</dd>
                        </div>
                    ))}
                </dl>
            </details>
            {remotePending && !checking && (
                <p className="basis-full text-xs leading-relaxed text-muted-foreground">{t('notifications.nativeRemotePendingHint')}</p>
            )}
        </StatusNotice>
    );
};
