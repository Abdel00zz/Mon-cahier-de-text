import { apiFetch } from '@/infrastructure/device/apiFetch';
import { SYNC_ENCODING } from './syncProtocol';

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
  return error instanceof TypeError || (error instanceof Error && error.name === 'AbortError');
}

export function retryDelayMs(attempt: number, retryAfter?: string | null): number {
  if (retryAfter) {
    const seconds = Number(retryAfter);
    if (Number.isFinite(seconds) && seconds >= 0) {
      return Math.min(60_000, Math.max(500, Math.round(seconds * 1_000)));
    }
    const targetMs = Date.parse(retryAfter);
    if (Number.isFinite(targetMs)) {
      return Math.min(60_000, Math.max(500, targetMs - Date.now()));
    }
  }
  const base = Math.min(45_000, 1_000 * Math.pow(2, Math.min(Math.max(0, attempt), 5)));
  const jitter = Math.round(Math.random() * 400);
  return base + jitter;
}

const textEncoder = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null;

export function syncJsonBytes(value: unknown): number {
  const json = JSON.stringify(value) ?? '';
  return textEncoder ? textEncoder.encode(json).byteLength : json.length;
}

export async function requestSyncJson<T = unknown>(
  url: string,
  init: RequestInit = {},
  timeoutMs = 20_000,
): Promise<T> {
  const controller = new AbortController();
  const externalSignal = init.signal;
  let abortedByTimeout = false;

  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  const timer =
    typeof setTimeout === 'function' && timeoutMs > 0
      ? setTimeout(() => {
          abortedByTimeout = true;
          controller.abort();
        }, timeoutMs)
      : undefined;

  try {
    const response = await apiFetch(url, { ...init, signal: controller.signal });
    const text = await response.text();
    let parsed: Record<string, unknown> | undefined;
    if (text) {
      try {
        parsed = JSON.parse(text) as Record<string, unknown>;
      } catch {
        if (!response.ok) {
          throw new SyncRequestError(response.statusText || 'Réponse serveur invalide.', response.status);
        }
        throw new SyntaxError('Invalid JSON response');
      }
    }

    if (!response.ok) {
      const message =
        (parsed && typeof parsed.error === 'string' && parsed.error) ||
        response.statusText ||
        'Erreur réseau.';
      const code = parsed && typeof parsed.code === 'string' ? parsed.code : undefined;
      const retryAfter = response.headers.get('Retry-After');
      throw new SyncRequestError(message, response.status, code, retryAfter);
    }

    return (parsed ?? {}) as T;
  } catch (error) {
    if (error instanceof SyncRequestError) throw error;
    if (abortedByTimeout) {
      throw new SyncRequestError('Délai de synchronisation dépassé.', 0, 'TIMEOUT');
    }
    throw error;
  } finally {
    if (timer !== undefined) clearTimeout(timer);
    externalSignal?.removeEventListener('abort', onExternalAbort);
  }
}

let cachedCompressionSupport: boolean | null = null;

async function supportsCompressedSync(headers: HeadersInit | undefined, signal?: AbortSignal | null): Promise<boolean> {
  if (cachedCompressionSupport !== null) return cachedCompressionSupport;
  if (typeof CompressionStream === 'undefined') {
    cachedCompressionSupport = false;
    return false;
  }
  try {
    const caps = await requestSyncJson<{ encoding?: string }>(
      '/api/sync?scope=capabilities',
      { credentials: 'same-origin', headers, signal },
      8_000,
    );
    cachedCompressionSupport = caps.encoding === SYNC_ENCODING;
    return cachedCompressionSupport;
  } catch {
    return false;
  }
}

async function gzipBase64(text: string): Promise<string> {
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'));
  const buffer = await new Response(stream).arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

const COMPRESS_THRESHOLD_BYTES = 500 * 1024;

export async function requestSyncPush<T = unknown>(payload: unknown, init: RequestInit): Promise<T> {
  const json = JSON.stringify(payload);
  const byteLength = textEncoder ? textEncoder.encode(json).byteLength : json.length;
  let body = json;

  if (byteLength > COMPRESS_THRESHOLD_BYTES && init.keepalive !== true) {
    if (await supportsCompressedSync(init.headers, init.signal)) {
      const encoded = await gzipBase64(json);
      body = JSON.stringify({ encoding: SYNC_ENCODING, data: encoded });
    }
  }

  return requestSyncJson<T>('/api/sync', { ...init, body }, 30_000);
}

export function planPushBatches<T extends { classId: string; bytes: number }>(
  entries: readonly T[],
  budgetBytes: number,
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
      if (current.length > 0) {
        batches.push(current);
        current = [];
        currentBytes = 0;
      }
      oversized.push(entry);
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

  return { batches, oversized };
}
