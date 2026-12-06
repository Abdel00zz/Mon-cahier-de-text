const VIBRATION_STORAGE_KEY = 'cdt_notification_vibration_v1';

export async function writeNotificationVibration(enabled: boolean): Promise<void> {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(VIBRATION_STORAGE_KEY, enabled ? '1' : '0');
  } catch {
    /* stockage indisponible */
  }
}

export function readNotificationVibration(): boolean {
  if (typeof localStorage === 'undefined') return false;
  try {
    return localStorage.getItem(VIBRATION_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}
