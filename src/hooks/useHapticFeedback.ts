/**
 * Retour haptique de la PWA, sans couche native.
 *
 *  - Android (Chrome, Edge, Samsung Internet) : API Vibration, motifs courts.
 *  - iOS 18+ (Safari, écran d'accueil) : pas d'API Vibration ; basculer un
 *    interrupteur natif `<input type="checkbox" switch>` produit le « tic »
 *    du système. Un seul interrupteur caché est réutilisé, hors du flux
 *    d'accessibilité.
 *  - Ailleurs, ou mouvement réduit demandé : silence.
 */

const patterns: Record<string, number | number[]> = {
  light: 8,
  medium: 16,
  heavy: 24,
  soft: 5,
  rigid: 12,
};

const notificationPatterns: Record<string, number[]> = {
  success: [8, 30, 8],
  warning: [12, 40, 12],
  error: [16, 40, 16, 40, 16],
};

/** Nombre de « tics » iOS pour une notification (succès = 1, alerte = 2, erreur = 3). */
const notificationTicks: Record<string, number> = { success: 1, warning: 2, error: 3 };

const prefersReducedMotion = (): boolean =>
  typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

let lastSelectionTime = 0;
const SELECTION_THROTTLE_MS = 35;

type HapticImpactStyle = 'light' | 'medium' | 'heavy' | 'soft' | 'rigid';
type HapticNotificationType = 'success' | 'warning' | 'error';

export interface HapticFeedback {
  impact: (style?: HapticImpactStyle) => void;
  notification: (type: HapticNotificationType) => void;
  selection: () => void;
}

const canVibrate = (): boolean => {
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return false;
  const activation = (navigator as Navigator & { userActivation?: { hasBeenActive?: boolean } }).userActivation;
  return activation ? Boolean(activation.hasBeenActive) : true;
};

let iosSwitch: HTMLLabelElement | null = null;

/** Interrupteur natif caché : son basculement déclenche le tic haptique d'iOS 18+. */
const iosTick = (): void => {
  if (typeof document === 'undefined' || !document.body) return;
  if (!iosSwitch?.isConnected) {
    const label = document.createElement('label');
    label.setAttribute('aria-hidden', 'true');
    label.style.cssText = 'position:fixed;inset-inline-start:-100px;top:0;width:1px;height:1px;overflow:hidden;opacity:0;pointer-events:none';
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.setAttribute('switch', '');
    input.tabIndex = -1;
    label.append(input);
    document.body.append(label);
    iosSwitch = label;
  }
  iosSwitch.click();
};

const pulse = (vibrateMs: number | number[], ticks = 1): void => {
  if (prefersReducedMotion()) return;
  if (canVibrate()) {
    try { navigator.vibrate(vibrateMs); } catch { /* silencieux */ }
    return;
  }
  try {
    iosTick();
    for (let tick = 1; tick < ticks; tick += 1) setTimeout(iosTick, tick * 90);
  } catch { /* silencieux */ }
};

/** Singleton haptique partagé pour toute l'application. */
export const hapticFeedback: HapticFeedback = {
  impact(style: HapticImpactStyle = 'light') {
    pulse(patterns[style] ?? 8);
  },
  notification(type: HapticNotificationType) {
    pulse(notificationPatterns[type] ?? [8], notificationTicks[type] ?? 1);
  },
  selection() {
    const now = Date.now();
    if (now - lastSelectionTime < SELECTION_THROTTLE_MS) return;
    lastSelectionTime = now;
    pulse(10);
  },
};

/** Hook retournant l'instance singleton `hapticFeedback`. */
export const useHapticFeedback = (): HapticFeedback => hapticFeedback;
