import { SYNCABLE_KEYS } from './syncSettings';

export const CLOUD_SYNC_INTERVAL_MS = 12_000;

const SYNCABLE_KEY_SET = new Set<string>(SYNCABLE_KEYS as readonly string[]);

export function cloudSyncDelay(nowMs: number, lastCloudRequestAtMs: number): number {
    if (!lastCloudRequestAtMs || lastCloudRequestAtMs <= 0) return 0;
    const elapsed = nowMs - lastCloudRequestAtMs;
    return elapsed >= CLOUD_SYNC_INTERVAL_MS ? 0 : CLOUD_SYNC_INTERVAL_MS - elapsed;
}

export function touchesSyncableSettings(keys?: string[]): boolean {
    if (!keys || keys.length === 0) return true;
    return keys.some(key => SYNCABLE_KEY_SET.has(key));
}
