import { isNetworkOnline } from './networkStatus.js';

export function isForegroundOnline(): boolean {
  const visible = typeof document === 'undefined' || document.visibilityState === 'visible';
  return visible && isNetworkOnline();
}

export function millisecondsUntilNextMoroccoDay(
  now: Date = new Date(),
  calendar?: { fuseau?: string },
): number {
  const timeZone = calendar?.fuseau || 'Africa/Casablanca';
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone,
      hourCycle: 'h23',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }).formatToParts(now);
    const num = (type: string) => Number(parts.find(p => p.type === type)?.value ?? 0);
    const elapsedMs =
      (num('hour') * 3600 + num('minute') * 60 + num('second')) * 1000 + now.getMilliseconds();
    const remaining = 86_400_000 - elapsedMs;
    return Math.max(1000, Math.min(86_400_000, remaining + 150));
  } catch {
    const elapsedMs =
      (now.getUTCHours() * 3600 + now.getUTCMinutes() * 60 + now.getUTCSeconds()) * 1000 +
      now.getUTCMilliseconds();
    return Math.max(1000, 86_400_000 - elapsedMs + 150);
  }
}

export interface ForegroundPollingOptions {
  interval: number;
  minIntervalBetweenRuns?: number;
  getLastRunAt?: () => number;
  onInactive?: () => void;
}

export function startForegroundPolling(
  task: () => unknown,
  options: ForegroundPollingOptions,
): () => void {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return () => {};
  }

  let disposed = false;
  let timerId: number | null = null;
  const interval = Math.max(1000, options.interval);
  const minInterval = Math.max(0, options.minIntervalBetweenRuns ?? 0);

  const remainingCooldown = (): number => {
    if (!minInterval || !options.getLastRunAt) return 0;
    const last = options.getLastRunAt();
    return last > 0 ? Math.max(0, last + minInterval - Date.now()) : 0;
  };

  const clear = () => {
    if (timerId !== null) {
      window.clearTimeout(timerId);
      timerId = null;
    }
  };

  const schedule = (delayMs = interval) => {
    clear();
    if (disposed || !isForegroundOnline()) return;
    const effectiveDelay = Math.max(delayMs, remainingCooldown());
    timerId = window.setTimeout(() => {
      timerId = null;
      if (disposed || !isForegroundOnline()) return;
      Promise.resolve(task())
        .catch(() => {})
        .finally(() => {
          if (!disposed && isForegroundOnline()) {
            schedule(interval);
          }
        });
    }, effectiveDelay);
  };

  const syncActivity = () => {
    if (disposed) return;
    if (isForegroundOnline()) {
      const waitMs = remainingCooldown();
      if (waitMs > 0) {
        schedule(waitMs);
        return;
      }
      Promise.resolve(task())
        .catch(() => {})
        .finally(() => {
          if (!disposed && isForegroundOnline()) schedule(interval);
        });
    } else {
      clear();
      options.onInactive?.();
    }
  };

  const onOnline = () => syncActivity();
  const onOffline = () => {
    clear();
    options.onInactive?.();
  };
  const onVisibility = () => {
    if (document.visibilityState === 'visible') {
      syncActivity();
    } else {
      clear();
      options.onInactive?.();
    }
  };

  window.addEventListener('online', onOnline);
  window.addEventListener('offline', onOffline);
  document.addEventListener('visibilitychange', onVisibility);

  if (isForegroundOnline()) {
    schedule(interval);
  }

  return () => {
    disposed = true;
    clear();
    window.removeEventListener('online', onOnline);
    window.removeEventListener('offline', onOffline);
    document.removeEventListener('visibilitychange', onVisibility);
  };
}
