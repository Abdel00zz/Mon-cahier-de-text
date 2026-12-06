import { IDLE_BOOTSTRAP, type BootstrapSignals } from '../../domain/sync/bootstrapProgress';

let current: BootstrapSignals = { ...IDLE_BOOTSTRAP };
const listeners = new Set<() => void>();

const emit = () => {
  for (const listener of listeners) listener();
};

export const bootstrapStore = {
  getSnapshot: (): BootstrapSignals => current,
  subscribe: (listener: () => void): (() => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  markTimetable: (): void => {
    if (current.timetable) return;
    current = { ...current, timetable: true };
    emit();
  },
  markClasses: (): void => {
    if (current.classes) return;
    current = { ...current, classes: true };
    emit();
  },
  reset: (): void => {
    if (!current.timetable && !current.classes) return;
    current = { ...IDLE_BOOTSTRAP };
    emit();
  },
};
