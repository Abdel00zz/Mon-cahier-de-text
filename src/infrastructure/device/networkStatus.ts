const listeners = new Set<() => void>();
let bound = false;

const notify = () => {
  listeners.forEach(listener => {
    try {
      listener();
    } catch {
      // Listener errors should not break other network subscribers.
    }
  });
};

function ensureBound(): void {
  if (bound || typeof window === 'undefined') return;
  bound = true;
  window.addEventListener('online', notify);
  window.addEventListener('offline', notify);
}

export function isNetworkOnline(): boolean {
  if (typeof navigator === 'undefined') return true;
  return navigator.onLine !== false;
}

export function subscribeNetworkStatus(listener: () => void): () => void {
  ensureBound();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
