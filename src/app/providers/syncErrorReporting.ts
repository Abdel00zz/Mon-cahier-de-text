import { useCallback, useRef } from 'react';
import { toast } from 'sonner';
import { logger } from '../../lib/logger';
import { translateLocaleMessage } from '../../i18n/messages';
import { readCachedConfig } from '../../infrastructure/storage/configStorage';
import { LocalSyncDataError } from '../../infrastructure/storage/localJson';
import { isQuotaError } from '../../infrastructure/storage/safeStorage';
import { SyncRequestError } from '../../infrastructure/sync/syncTransport';

export type SyncStatus = 'idle' | 'pending' | 'syncing' | 'synced' | 'offline' | 'error';

export const syncText = (key: string, values: Record<string, string | number> = {}): string => {
    const locale = readCachedConfig().applicationLocale;
    return translateLocaleMessage(locale === 'fr' || locale === 'en' || locale === 'ar' ? locale : 'ar', key, values);
};

/** Erreurs de synchronisation : un toast par cause, pas par tentative. */
export const useSyncErrorReporting = (setSyncStatus: (status: SyncStatus) => void) => {
    // dernière cause d'erreur notifiée
    const lastErrorKeyRef = useRef<string | null>(null);

    const notifySyncError = useCallback((status: number, message?: string) => {
        const key = String(status);
        if (lastErrorKeyRef.current === key) return;
        // Pendant l'onboarding, ne pas interrompre l'utilisateur : l'erreur de
        // synchro reste visible via l'état « Erreur » une fois le parcours fini.
        if (readCachedConfig().hasCompletedWelcome !== true) return;
        lastErrorKeyRef.current = key;
        if (status === 401) {
            toast.error(syncText('sync.sessionExpired'), { duration: 10_000 });
        } else if (status === 409) {
            toast.error(syncText('sync.accountChanged'), { duration: 10_000 });
        } else if (status === 413) {
            toast.error(message ?? syncText('sync.tooLarge'), { duration: 10_000 });
        } else {
            toast.error(
                message ? syncText('sync.failedWithMessage', { message }) : syncText('sync.failed'),
                { duration: 8_000 }
            );
        }
    }, []);

    const reportSyncFailure = useCallback((error: unknown) => {
        logger.error('Synchronization failed', error);
        if (error instanceof LocalSyncDataError) {
            setSyncStatus('error');
            if (lastErrorKeyRef.current !== 'local-data') {
                lastErrorKeyRef.current = 'local-data';
                toast.error(syncText('sync.localDataUnreadable'), { duration: 10_000 });
            }
        } else if (isQuotaError(error)) {
            setSyncStatus('error');
            if (lastErrorKeyRef.current !== 'local-storage-quota') {
                lastErrorKeyRef.current = 'local-storage-quota';
                toast.error(syncText('sync.localStorageFull'), { duration: 10_000 });
            }
        } else if (error instanceof SyncRequestError && error.status !== 0) {
            setSyncStatus('error');
            notifySyncError(error.status, error.message);
        } else {
            setSyncStatus('offline');
        }
    }, [notifySyncError, setSyncStatus]);

    return { lastErrorKeyRef, notifySyncError, reportSyncFailure };
};
