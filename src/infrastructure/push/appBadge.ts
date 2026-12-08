let badgeEnabled = true;
let lastBadgeUpdatedAt = 0;

type BadgeNavigator = {
    setAppBadge?: (count?: number) => Promise<void>;
    clearAppBadge?: () => Promise<void>;
};

export function enableInboxBadge(): void {
    badgeEnabled = true;
}

export async function clearInboxBadge(): Promise<void> {
    badgeEnabled = false;
    lastBadgeUpdatedAt = Date.now();
    if (typeof navigator === 'undefined') return;
    const nav = navigator as BadgeNavigator;
    try {
        await nav.clearAppBadge?.();
    } catch {
        // Unsupported on this browser
    }
}

export async function syncInboxBadge(
    _owner: string,
    unreadCount: number,
    updatedAt: number = Date.now(),
): Promise<void> {
    if (!badgeEnabled || updatedAt < lastBadgeUpdatedAt) return;
    lastBadgeUpdatedAt = updatedAt;
    if (typeof navigator === 'undefined') return;
    const nav = navigator as BadgeNavigator;
    try {
        if (unreadCount > 0) {
            await nav.setAppBadge?.(unreadCount);
        } else {
            await nav.clearAppBadge?.();
        }
    } catch {
        // Unsupported on this browser
    }
}
