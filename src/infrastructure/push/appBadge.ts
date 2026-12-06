import { applyAppBadge, nextInboxBadge, type InboxBadgeState } from '@/domain/notifications/appBadge';

const BADGE_STORAGE_KEY = 'cdt_inbox_badge_v1';
let badgeEnabled = false;

function readStoredBadge(): InboxBadgeState | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(BADGE_STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return nextInboxBadge(null, parsed);
  } catch {
    return null;
  }
}

async function postBadgeToServiceWorker(message: { type: 'INBOX_BADGE'; count: number } | { type: 'CLEAR_INBOX_BADGE' }): Promise<void> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  try {
    if (navigator.serviceWorker.controller) {
      navigator.serviceWorker.controller.postMessage(message);
      return;
    }
    const reg = await navigator.serviceWorker.getRegistration?.();
    reg?.active?.postMessage(message);
  } catch {
    /* service worker indisponible */
  }
}

export async function clearInboxBadge(): Promise<void> {
  badgeEnabled = false;
  if (typeof localStorage !== 'undefined') {
    try { localStorage.removeItem(BADGE_STORAGE_KEY); } catch { /* ignore */ }
  }
  if (typeof navigator !== 'undefined') {
    await applyAppBadge(navigator as unknown as { clearAppBadge?: () => Promise<void> }, 0);
  }
  await postBadgeToServiceWorker({ type: 'CLEAR_INBOX_BADGE' });
}

export function enableInboxBadge(): void {
  badgeEnabled = true;
  const cached = readStoredBadge();
  if (cached && typeof navigator !== 'undefined') {
    void applyAppBadge(navigator as unknown as { setAppBadge?: (count?: number) => Promise<void>; clearAppBadge?: () => Promise<void> }, cached.count);
  }
}

export async function syncInboxBadge(owner: string, count: number, updatedAt: number): Promise<void> {
  if (!badgeEnabled) badgeEnabled = true;
  const previous = readStoredBadge();
  const next = nextInboxBadge(previous, { owner, count, updatedAt });
  if (!next) return;
  if (typeof localStorage !== 'undefined') {
    try { localStorage.setItem(BADGE_STORAGE_KEY, JSON.stringify(next)); } catch { /* ignore */ }
  }
  if (typeof navigator !== 'undefined') {
    await applyAppBadge(navigator as unknown as { setAppBadge?: (count?: number) => Promise<void>; clearAppBadge?: () => Promise<void> }, next.count);
  }
  await postBadgeToServiceWorker(
    next.count > 0 ? { type: 'INBOX_BADGE', count: next.count } : { type: 'CLEAR_INBOX_BADGE' },
  );
}
