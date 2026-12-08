import { readStorageItem, writeStorageItem } from '../storage/safeStorage';

const HANDLED_SESSION_KEY = 'cdt_handled_session_v1';

export interface CurrentSessionClaim {
    scope: string;
    key: string;
    classIds: string[];
}

export function sessionClaimedByClass(
    classId: string | undefined,
    session: CurrentSessionClaim,
): boolean {
    if (!classId || !session.key) return false;
    return session.classIds.includes(classId);
}

export function markCurrentSessionHandled(scope: string, key: string): void {
    if (!key) return;
    writeStorageItem(`${HANDLED_SESSION_KEY}_${scope}`, key);
}

export function isCurrentSessionHandled(scope: string, key: string): boolean {
    if (!key) return false;
    return readStorageItem(`${HANDLED_SESSION_KEY}_${scope}`) === key;
}
