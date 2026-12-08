import { apiFetch } from '../../platform/apiFetch';
import { PUSH_BATCH_BUDGET_BYTES, SYNC_REQUEST_TIMEOUT_MS } from './syncProtocol';

export class SyncRequestError extends Error {
    status: number;
    code?: string;
    retryAfter?: string | null;

    constructor(message: string, status = 0, code?: string, retryAfter?: string | null) {
        super(message);
        this.name = 'SyncRequestError';
        this.status = status;
        this.code = code;
        this.retryAfter = retryAfter ?? null;
    }
}

export function isRetryableSyncError(error: unknown): boolean {
    if (error instanceof SyncRequestError) {
        return (
            error.status === 0 ||
            error.status === 408 ||
            error.status === 429 ||
            error.status >= 500 ||
            error.code === 'WRITE_CONFLICT'
        );
    }
    return error instanceof TypeError;
}

export function retryDelayMs(attempt: number, retryAfter?: string | null): number {
    if (retryAfter) {
        const seconds = Number(retryAfter);
        if (Number.isFinite(seconds) && seconds > 0) {
            return Math.min(60_000, Math.round(seconds * 1000));
        }
        const dateMs = Date.parse(retryAfter);
        if (!Number.isNaN(dateMs)) {
            return Math.min(60_000, Math.max(1000, dateMs - Date.now()));
        }
    }
    const base = Math.min(30_000, 1000 * Math.pow(2, Math.max(0, attempt)));
    const jitter = Math.floor(Math.random() * 500);
    return base + jitter;
}

export function syncJsonBytes(value: unknown): number {
    try {
        const json = JSON.stringify(value);
        if (typeof TextEncoder !== 'undefined') {
            return new TextEncoder().encode(json).length;
        }
        return json.length * 2;
    } catch {
        return 0;
    }
}

export interface BatchableEntry {
    classId: string;
    bytes: number;
}

export function planPushBatches<T extends BatchableEntry>(
    entries: T[],
    budgetBytes: number = PUSH_BATCH_BUDGET_BYTES,
): { batches: T[][]; oversized: T[] } {
    if (entries.length === 0) {
        return { batches: [[]], oversized: [] };
    }

    const batches: T[][] = [];
    const oversized: T[] = [];
    let current: T[] = [];
    let currentBytes = 0;

    for (const entry of entries) {
        if (entry.bytes > budgetBytes) {
            oversized.push(entry);
            if (current.length > 0) {
                batches.push(current);
                current = [];
                currentBytes = 0;
            }
            batches.push([entry]);
            continue;
        }
        if (current.length > 0 && currentBytes + entry.bytes > budgetBytes) {
            batches.push(current);
            current = [entry];
            currentBytes = entry.bytes;
        } else {
            current.push(entry);
            currentBytes += entry.bytes;
        }
    }

    if (current.length > 0) {
        batches.push(current);
    }

    return { batches: batches.length > 0 ? batches : [[]], oversized };
}

export async function requestSyncJson<T = unknown>(
    input: string,
    init: RequestInit = {},
    timeoutMs: number = SYNC_REQUEST_TIMEOUT_MS,
): Promise<T> {
    const controller = new AbortController();
    const externalSignal = init.signal;
    const onExternalAbort = () => controller.abort();
    if (externalSignal) {
        if (externalSignal.aborted) {
            controller.abort();
        } else {
            externalSignal.addEventListener('abort', onExternalAbort, { once: true });
        }
    }

    const timer = timeoutMs > 0 ? setTimeout(() => controller.abort(), timeoutMs) : null;
    try {
        const response = await apiFetch(input, {
            ...init,
            signal: controller.signal,
        });
        const text = await response.text();
        let data: any = {};
        if (text) {
            try {
                data = JSON.parse(text);
            } catch {
                if (!response.ok) {
                    throw new SyncRequestError(
                        response.statusText || `Erreur HTTP ${response.status}`,
                        response.status,
                        undefined,
                        response.headers.get('Retry-After'),
                    );
                }
                throw new SyntaxError('Réponse JSON invalide.');
            }
        }
        if (!response.ok) {
            throw new SyncRequestError(
                typeof data?.error === 'string' && data.error ? data.error : response.statusText || `Erreur HTTP ${response.status}`,
                response.status,
                typeof data?.code === 'string' ? data.code : undefined,
                response.headers.get('Retry-After'),
            );
        }
        return data as T;
    } catch (error) {
        if (error instanceof SyncRequestError || error instanceof SyntaxError) {
            throw error;
        }
        if (error instanceof DOMException && error.name === 'AbortError') {
            if (externalSignal?.aborted) {
                throw error;
            }
            throw new SyncRequestError('Délai de connexion dépassé.', 408);
        }
        throw new SyncRequestError('Connexion interrompue.', 0);
    } finally {
        if (timer !== null) clearTimeout(timer);
        if (externalSignal) externalSignal.removeEventListener('abort', onExternalAbort);
    }
}

export async function requestSyncPush<T = any>(
    payload: unknown,
    init: RequestInit = {},
): Promise<T> {
    return requestSyncJson<T>('/api/sync', {
        ...init,
        method: init.method ?? 'POST',
        body: JSON.stringify(payload),
    });
}
