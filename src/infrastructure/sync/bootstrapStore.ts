import { IDLE_BOOTSTRAP, type BootstrapSignals } from '../../domain/sync/bootstrapProgress';

type Listener = () => void;

const listeners = new Set<Listener>();
let signals: BootstrapSignals = { ...IDLE_BOOTSTRAP };

function emit(): void {
    for (const listener of Array.from(listeners)) {
        try {
            listener();
        } catch {
            // Ignore listener errors
        }
    }
}

export const bootstrapStore = {
    getSnapshot(): BootstrapSignals {
        return signals;
    },
    subscribe(listener: Listener): () => void {
        listeners.add(listener);
        return () => {
            listeners.delete(listener);
        };
    },
    markTimetable(): void {
        if (signals.timetable) return;
        signals = { ...signals, timetable: true };
        emit();
    },
    markClasses(): void {
        if (signals.classes) return;
        signals = { ...signals, classes: true };
        emit();
    },
    reset(): void {
        if (!signals.timetable && !signals.classes) return;
        signals = { ...IDLE_BOOTSTRAP };
        emit();
    },
};
