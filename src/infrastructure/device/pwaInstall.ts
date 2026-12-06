export type PwaPlatform = 'ios' | 'android' | 'desktop';

export interface PwaInstallSnapshot {
  platform: PwaPlatform;
  installed: boolean;
  canPrompt: boolean;
  shouldAskInstall: boolean;
  installing: boolean;
  guideOpen: boolean;
}

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

const INSTALLED_STORAGE_KEY = 'cdt_pwa_installed_v1';
const listeners = new Set<() => void>();
let deferredPrompt: BeforeInstallPromptEvent | null = null;

function detectPlatform(): PwaPlatform {
  if (typeof navigator === 'undefined') return 'desktop';
  const ua = navigator.userAgent || '';
  const isIos =
    /iPad|iPhone|iPod/i.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (isIos) return 'ios';
  if (/Android/i.test(ua)) return 'android';
  return 'desktop';
}

function isRunningStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = navigator as Navigator & { standalone?: boolean };
  return (
    window.matchMedia?.('(display-mode: standalone)').matches === true ||
    window.matchMedia?.('(display-mode: fullscreen)').matches === true ||
    nav.standalone === true
  );
}

function readPersistedInstalled(): boolean {
  try {
    return localStorage.getItem(INSTALLED_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

function computeShouldAsk(platform: PwaPlatform, installed: boolean, canPrompt: boolean): boolean {
  if (installed) return false;
  if (canPrompt) return true;
  return platform === 'ios' || platform === 'android';
}

let snapshot: PwaInstallSnapshot = (() => {
  const platform = detectPlatform();
  const installed = isRunningStandalone() || readPersistedInstalled();
  return {
    platform,
    installed,
    canPrompt: false,
    shouldAskInstall: computeShouldAsk(platform, installed, false),
    installing: false,
    guideOpen: false,
  };
})();

function emit(): void {
  listeners.forEach(listener => {
    try {
      listener();
    } catch {
      // Ignore listener failures.
    }
  });
}

function updateSnapshot(patch: Partial<PwaInstallSnapshot>): void {
  const nextBase = { ...snapshot, ...patch };
  const next: PwaInstallSnapshot = {
    ...nextBase,
    shouldAskInstall: computeShouldAsk(nextBase.platform, nextBase.installed, nextBase.canPrompt),
  };
  if (
    next.platform === snapshot.platform &&
    next.installed === snapshot.installed &&
    next.canPrompt === snapshot.canPrompt &&
    next.shouldAskInstall === snapshot.shouldAskInstall &&
    next.installing === snapshot.installing &&
    next.guideOpen === snapshot.guideOpen
  ) {
    return;
  }
  snapshot = next;
  emit();
}

export function initPwaInstall(): () => void {
  if (typeof window === 'undefined') return () => {};

  const syncStandalone = () => {
    const installed = isRunningStandalone() || readPersistedInstalled();
    updateSnapshot({ installed });
  };

  const onBeforeInstallPrompt = (event: Event) => {
    event.preventDefault();
    deferredPrompt = event as BeforeInstallPromptEvent;
    updateSnapshot({ canPrompt: true });
  };

  const onAppInstalled = () => {
    deferredPrompt = null;
    try {
      localStorage.setItem(INSTALLED_STORAGE_KEY, 'true');
    } catch {
      // Ignore storage error.
    }
    updateSnapshot({ installed: true, canPrompt: false, installing: false, guideOpen: false });
  };

  const displayMedia = window.matchMedia?.('(display-mode: standalone)');
  window.addEventListener('beforeinstallprompt', onBeforeInstallPrompt);
  window.addEventListener('appinstalled', onAppInstalled);
  displayMedia?.addEventListener?.('change', syncStandalone);
  syncStandalone();

  return () => {
    window.removeEventListener('beforeinstallprompt', onBeforeInstallPrompt);
    window.removeEventListener('appinstalled', onAppInstalled);
    displayMedia?.removeEventListener?.('change', syncStandalone);
  };
}

export function getPwaInstallSnapshot(): PwaInstallSnapshot {
  return snapshot;
}

export function subscribePwaInstall(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function setPwaGuideOpen(open: boolean): void {
  updateSnapshot({ guideOpen: open });
}

export function markPwaInstalled(): void {
  deferredPrompt = null;
  try {
    localStorage.setItem(INSTALLED_STORAGE_KEY, 'true');
  } catch {
    // Ignore storage error.
  }
  updateSnapshot({ installed: true, canPrompt: false, installing: false, guideOpen: false });
}

export async function triggerPwaInstall(): Promise<void> {
  if (snapshot.installing) return;
  if (!deferredPrompt) {
    updateSnapshot({ guideOpen: true });
    return;
  }

  updateSnapshot({ installing: true });
  try {
    await deferredPrompt.prompt();
    const choice = await deferredPrompt.userChoice;
    if (choice.outcome === 'accepted') {
      markPwaInstalled();
    } else {
      deferredPrompt = null;
      updateSnapshot({ canPrompt: false, installing: false });
    }
  } catch {
    updateSnapshot({ installing: false, guideOpen: true });
  }
}
