import { writeStorageItem } from '../storage/safeStorage';

const VIBRATION_PREF_KEY = 'cdt_notification_vibration_v1';

export async function writeNotificationVibration(enabled: boolean): Promise<void> {
    writeStorageItem(VIBRATION_PREF_KEY, enabled ? '1' : '0');
}
