import { SYNCABLE_KEYS } from './syncSettings';

export const CLOUD_SYNC_INTERVAL_MS = 2_500;

export function cloudSyncDelay(now: number, lastCloudRequestAt: number): number {
  if (!Number.isFinite(lastCloudRequestAt) || lastCloudRequestAt <= 0) return 0;
  return Math.max(0, lastCloudRequestAt + CLOUD_SYNC_INTERVAL_MS - now);
}

const SYNCABLE_KEY_SET = new Set<string>(SYNCABLE_KEYS);

export function touchesSyncableSettings(keys?: readonly string[]): boolean {
  if (!keys || keys.length === 0) return true;
  return keys.some(key => key === 'notificationSettings' || SYNCABLE_KEY_SET.has(key));
}
