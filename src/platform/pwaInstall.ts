export type PwaPlatform = 'ios' | 'android' | 'desktop';

export interface PwaInstallSnapshot {
  installed: boolean;
  installing: boolean;
  canPrompt: boolean;
  shouldAskInstall: boolean;
  guideOpen: boolean;
  platform: PwaPlatform;
}

const listeners = new Set<() => void>();
let deferredPrompt: { prompt: () => Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> } | null = null;

function detectPlatform(): PwaPlatform {
  if (typeof navigator === 'undefined') return 'desktop';
  const ua = navigator.userAgent || '';
  if (/iPad|iPhone|iPod/i.test(ua)) return 'ios';
  if (/Android/i.test(ua)) return 'android';
  return 'desktop';
}

function isStandaloneMode(): boolean {
  if (typeof window === 'undefined') return false;
  return Boolean(
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (navigator as { standalone?: boolean }).standalone,
  );
}

let snapshot: PwaInstallSnapshot = {
  installed: isStandaloneMode(),
  installing: false,
  canPrompt: false,
  shouldAskInstall: false,
  guideOpen: false,
  platform: detectPlatform(),
};

function update(patch: Partial<PwaInstallSnapshot>) {
  snapshot = { ...snapshot, ...patch };
  for (const listener of listeners) listener();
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

export function initPwaInstall(): () => void {
  if (typeof window === 'undefined') return () => {};
  const onBeforeInstall = (event: Event) => {
    event.preventDefault();
    deferredPrompt = event as unknown as typeof deferredPrompt;
    update({ canPrompt: true, shouldAskInstall: !snapshot.installed });
  };
  const onInstalled = () => {
    deferredPrompt = null;
    update({ installed: true, canPrompt: false, shouldAskInstall: false, guideOpen: false });
  };
  window.addEventListener('beforeinstallprompt', onBeforeInstall);
  window.addEventListener('appinstalled', onInstalled);
  return () => {
    window.removeEventListener('beforeinstallprompt', onBeforeInstall);
    window.removeEventListener('appinstalled', onInstalled);
  };
}

export function setPwaGuideOpen(open: boolean): void {
  update({ guideOpen: open });
}

export function markPwaInstalled(): void {
  update({ installed: true, shouldAskInstall: false, guideOpen: false });
}

export async function triggerPwaInstall(): Promise<void> {
  if (deferredPrompt) {
    try {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === 'accepted') {
        markPwaInstalled();
      }
      deferredPrompt = null;
      return;
    } catch {
      deferredPrompt = null;
    }
  }
  setPwaGuideOpen(true);
}
