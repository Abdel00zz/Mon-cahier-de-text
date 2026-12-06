export const MEASURES = {
  syncStart: 'cdt:sync:start',
  syncTimetable: 'cdt:sync:timetable',
  syncClasses: 'cdt:sync:classes',
} as const;

const isDev = (): boolean => {
  try {
    return Boolean((import.meta as { env?: { DEV?: boolean } }).env?.DEV);
  } catch {
    return false;
  }
};

export const measurements = {
  start(name: string): void {
    if (typeof performance === 'undefined' || typeof performance.mark !== 'function') return;
    try {
      performance.mark(`${name}:start`);
    } catch {
      // Ignore unsupported performance API errors.
    }
  },

  end(name: string): void {
    if (
      typeof performance === 'undefined' ||
      typeof performance.mark !== 'function' ||
      typeof performance.measure !== 'function'
    ) {
      return;
    }
    const startMark = `${name}:start`;
    const endMark = `${name}:end`;
    try {
      if (performance.getEntriesByName(startMark, 'mark').length === 0) return;
      performance.mark(endMark);
      const entry = performance.measure(name, startMark, endMark);
      if (isDev() && entry) {
        console.debug(`[perf] ${name}: ${entry.duration.toFixed(1)} ms`);
      }
      performance.clearMarks(startMark);
      performance.clearMarks(endMark);
      performance.clearMeasures(name);
    } catch {
      // Ignore missing mark or quota errors.
    }
  },
};
