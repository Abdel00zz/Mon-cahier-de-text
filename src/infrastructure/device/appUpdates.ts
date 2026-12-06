export function startAppUpdateChecks(): () => void {
  if (typeof window === 'undefined' || typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return () => {};
  }

  // Skip registering SW inside Vite dev server to avoid stale cache interference during HMR/dev.
  const isDev = (() => {
    try {
      return Boolean((import.meta as { env?: { DEV?: boolean } }).env?.DEV);
    } catch {
      return false;
    }
  })();
  if (isDev) return () => {};

  let cancelled = false;
  let reloading = false;
  let registration: ServiceWorkerRegistration | undefined;
  let intervalId: number | undefined;

  const canReloadSafely = (): boolean => {
    if (reloading) return false;
    return !document.querySelector('[data-pwa-update-blocked="true"]');
  };

  const activateWaitingWorker = (worker: ServiceWorker | null | undefined) => {
    if (!worker || !canReloadSafely()) return;
    worker.postMessage({ type: 'SKIP_WAITING' });
  };

  const onControllerChange = () => {
    if (cancelled || !canReloadSafely()) return;
    reloading = true;
    window.location.reload();
  };

  const checkForUpdate = () => {
    if (cancelled || document.visibilityState === 'hidden' || navigator.onLine === false) return;
    void registration?.update().catch(() => {});
    if (registration?.waiting) {
      activateWaitingWorker(registration.waiting);
    }
  };

  navigator.serviceWorker.addEventListener('controllerchange', onControllerChange);
  document.addEventListener('visibilitychange', checkForUpdate);
  window.addEventListener('online', checkForUpdate);

  void navigator.serviceWorker
    .register('/sw.js', { updateViaCache: 'none' })
    .then(reg => {
      if (cancelled) return;
      registration = reg;
      if (reg.waiting) activateWaitingWorker(reg.waiting);
      reg.addEventListener('updatefound', () => {
        const installing = reg.installing;
        if (!installing) return;
        installing.addEventListener('statechange', () => {
          if (installing.state === 'installed' && navigator.serviceWorker.controller) {
            activateWaitingWorker(installing);
          }
        });
      });
    })
    .catch(() => {});

  intervalId = window.setInterval(checkForUpdate, 30 * 60_000);

  return () => {
    cancelled = true;
    if (intervalId !== undefined) window.clearInterval(intervalId);
    navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange);
    document.removeEventListener('visibilitychange', checkForUpdate);
    window.removeEventListener('online', checkForUpdate);
  };
}
