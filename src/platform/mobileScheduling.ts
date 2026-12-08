import { isNetworkOnline } from './networkStatus';

export function isForegroundOnline(): boolean {
  if (!isNetworkOnline()) return false;
  if (typeof document === 'undefined') return true;
  return document.visibilityState !== 'hidden';
}

export interface ForegroundPollingOptions {
  interval: number;
  minIntervalBetweenRuns?: number;
  getLastRunAt?: () => number;
  onInactive?: () => void;
  immediate?: boolean;
}

export function startForegroundPolling(
  task: () => Promise<boolean | void> | boolean | void,
  options: ForegroundPollingOptions,
): () => void {
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let running = false;

  const clear = () => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  };

  const schedule = (delayMs: number) => {
    clear();
    if (stopped) return;
    timer = setTimeout(() => {
      void run();
    }, Math.max(1_000, delayMs));
  };

  const run = async () => {
    if (stopped || running) return;
    if (!isForegroundOnline()) {
      options.onInactive?.();
      return;
    }
    if (options.minIntervalBetweenRuns && options.getLastRunAt) {
      const elapsed = Date.now() - options.getLastRunAt();
      if (elapsed < options.minIntervalBetweenRuns) {
        schedule(options.minIntervalBetweenRuns - elapsed);
        return;
      }
    }
    running = true;
    try {
      await task();
    } catch {
      // task handles its own errors
    } finally {
      running = false;
      if (!stopped && isForegroundOnline()) {
        schedule(options.interval);
      }
    }
  };

  const onVisibilityOrOnline = () => {
    if (stopped) return;
    if (!isForegroundOnline()) {
      clear();
      options.onInactive?.();
    } else {
      void run();
    }
  };

  if (typeof window !== 'undefined') {
    window.addEventListener('online', onVisibilityOrOnline);
    window.addEventListener('offline', onVisibilityOrOnline);
  }
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', onVisibilityOrOnline);
  }

  if (options.immediate !== false && isForegroundOnline()) {
    void run();
  } else {
    schedule(options.interval);
  }

  return () => {
    stopped = true;
    clear();
    options.onInactive?.();
    if (typeof window !== 'undefined') {
      window.removeEventListener('online', onVisibilityOrOnline);
      window.removeEventListener('offline', onVisibilityOrOnline);
    }
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', onVisibilityOrOnline);
    }
  };
}

export function millisecondsUntilNextMoroccoDay(now: Date | number = Date.now(), _calendar?: unknown): number {
  const current = typeof now === 'number' ? new Date(now) : now;
  // Africa/Casablanca is UTC+1 (or UTC+0 during Ramadan), approximate cleanly to next midnight
  const nextMidnight = new Date(current);
  nextMidnight.setHours(24, 0, 5, 0);
  const diff = nextMidnight.getTime() - current.getTime();
  return diff > 1000 ? diff : 60_000;
}
