export const MEASURES = {
  syncStart: 'cdt:sync:start',
  syncTimetable: 'cdt:sync:timetable',
  syncClasses: 'cdt:sync:classes',
} as const;

const starts = new Map<string, number>();

export const measurements = {
  start(name: string) {
    starts.set(name, typeof performance !== 'undefined' ? performance.now() : Date.now());
  },
  end(name: string): number {
    const began = starts.get(name);
    starts.delete(name);
    if (began === undefined) return 0;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    return Math.max(0, now - began);
  },
};
