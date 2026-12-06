type VitalName = 'LCP' | 'CLS' | 'INP' | 'TTFB';
type VitalRating = 'good' | 'needs-improvement' | 'poor';

interface VitalMetric {
  name: VitalName;
  value: number;
  rating: VitalRating;
  route: string;
}

function classify(name: VitalName, value: number): VitalRating {
  if (name === 'LCP') return value <= 2500 ? 'good' : value <= 4000 ? 'needs-improvement' : 'poor';
  if (name === 'CLS') return value <= 0.1 ? 'good' : value <= 0.25 ? 'needs-improvement' : 'poor';
  if (name === 'INP') return value <= 200 ? 'good' : value <= 500 ? 'needs-improvement' : 'poor';
  return value <= 800 ? 'good' : value <= 1800 ? 'needs-improvement' : 'poor';
}

function isDev(): boolean {
  try {
    return Boolean((import.meta as { env?: { DEV?: boolean } }).env?.DEV);
  } catch {
    return false;
  }
}

function getEndpoint(): string {
  try {
    return String((import.meta as { env?: Record<string, unknown> }).env?.VITE_WEB_VITALS_ENDPOINT ?? '').trim();
  } catch {
    return '';
  }
}

export function initWebVitals(): () => void {
  if (typeof window === 'undefined' || typeof PerformanceObserver === 'undefined') {
    return () => {};
  }

  const metrics = new Map<VitalName, VitalMetric>();
  const observers: PerformanceObserver[] = [];
  let flushed = false;
  let clsTotal = 0;
  let inpWorst = 0;

  const record = (name: VitalName, value: number) => {
    const metric: VitalMetric = {
      name,
      value: Math.round(name === 'CLS' ? value * 1000 : value) / (name === 'CLS' ? 1000 : 1),
      rating: classify(name, value),
      route: window.location.hash || window.location.pathname,
    };
    metrics.set(name, metric);
    if (isDev()) {
      console.debug(`[vitals] ${metric.name}: ${metric.value} (${metric.rating})`);
    }
  };

  const observe = (type: string, callback: (entries: PerformanceEntryList) => void) => {
    try {
      if (!PerformanceObserver.supportedEntryTypes?.includes(type)) return;
      const observer = new PerformanceObserver(list => callback(list.getEntries()));
      observer.observe({ type, buffered: true });
      observers.push(observer);
    } catch {
      // Unsupported entry type.
    }
  };

  observe('largest-contentful-paint', entries => {
    const last = entries[entries.length - 1];
    if (last) record('LCP', last.startTime);
  });

  observe('layout-shift', entries => {
    for (const entry of entries as Array<PerformanceEntry & { value?: number; hadRecentInput?: boolean }>) {
      if (!entry.hadRecentInput && typeof entry.value === 'number') {
        clsTotal += entry.value;
      }
    }
    record('CLS', clsTotal);
  });

  observe('event', entries => {
    for (const entry of entries as Array<PerformanceEntry & { interactionId?: number }>) {
      if (entry.interactionId && entry.duration > inpWorst) {
        inpWorst = entry.duration;
        record('INP', inpWorst);
      }
    }
  });

  observe('navigation', entries => {
    const nav = entries[0] as PerformanceNavigationTiming | undefined;
    if (nav && nav.responseStart > 0) {
      record('TTFB', nav.responseStart);
    }
  });

  const flush = () => {
    if (flushed || metrics.size === 0) return;
    const endpoint = getEndpoint();
    if (!endpoint) return;
    flushed = true;
    const payload = JSON.stringify({ metrics: [...metrics.values()], timestamp: new Date().toISOString() });
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
        if (navigator.sendBeacon(endpoint, new Blob([payload], { type: 'application/json' }))) return;
      }
      void fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: payload,
        keepalive: true,
      }).catch(() => {});
    } catch {
      // Never throw on telemetry flush.
    }
  };

  const onVisibilityChange = () => {
    if (document.visibilityState === 'hidden') flush();
  };

  document.addEventListener('visibilitychange', onVisibilityChange);
  window.addEventListener('pagehide', flush);

  return () => {
    observers.forEach(observer => observer.disconnect());
    document.removeEventListener('visibilitychange', onVisibilityChange);
    window.removeEventListener('pagehide', flush);
  };
}
