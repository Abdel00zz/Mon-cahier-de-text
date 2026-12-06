const MAX_REPORTS_PER_SESSION = 20;
const MAX_FIELD_CHARS = 2000;

const sentSignatures = new Set<string>();
let reportCount = 0;

function truncate(value: string | undefined | null): string {
  if (!value) return '';
  return value.length > MAX_FIELD_CHARS ? value.slice(0, MAX_FIELD_CHARS) : value;
}

export function reportAppError(error: Error, info?: { componentStack?: string | null }): void {
  if (reportCount >= MAX_REPORTS_PER_SESSION) return;

  const name = truncate(error?.name || 'Error');
  const message = truncate(error?.message || String(error));
  const signature = `${name}:${message}`;
  if (sentSignatures.has(signature)) return;
  sentSignatures.add(signature);
  reportCount += 1;

  let endpoint = '';
  try {
    endpoint = String((import.meta as { env?: Record<string, unknown> }).env?.VITE_ERROR_ENDPOINT ?? '').trim();
  } catch {
    endpoint = '';
  }

  if (!endpoint) return;

  const payload = JSON.stringify({
    name,
    message,
    stack: truncate(error?.stack),
    componentStack: truncate(info?.componentStack),
    route: typeof window !== 'undefined' ? truncate(window.location.hash || window.location.pathname) : '',
    timestamp: new Date().toISOString(),
  });

  try {
    if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      const blob = new Blob([payload], { type: 'application/json' });
      if (navigator.sendBeacon(endpoint, blob)) return;
    }
    if (typeof fetch === 'function') {
      void fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: payload,
        keepalive: true,
      }).catch(() => {});
    }
  } catch {
    // Error reporting must never cascade into another UI failure.
  }
}
