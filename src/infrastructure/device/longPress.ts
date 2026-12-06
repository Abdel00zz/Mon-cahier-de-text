export const CLASS_HOLD_MS = 550;
export const LONG_PRESS_TOLERANCE_PX = 12;

export interface LongPressStartEvent {
  pointerId: number;
  pointerType: string;
  isPrimary: boolean;
  button: number;
  clientX: number;
  clientY: number;
}

export interface LongPressMoveEvent {
  clientX: number;
  clientY: number;
}

export function createLongPress(
  onTrigger: () => void,
  options?: { delayMs?: number; tolerancePx?: number },
) {
  const delayMs = options?.delayMs ?? CLASS_HOLD_MS;
  const tolerancePx = options?.tolerancePx ?? LONG_PRESS_TOLERANCE_PX;

  let timerId: number | null = null;
  let activePointerId: number | null = null;
  let startX = 0;
  let startY = 0;
  let suppressNextClick = false;

  const clearTimer = () => {
    if (timerId !== null && typeof window !== 'undefined') {
      window.clearTimeout(timerId);
    }
    timerId = null;
    activePointerId = null;
  };

  return {
    start(event: LongPressStartEvent) {
      clearTimer();
      suppressNextClick = false;
      if (!event.isPrimary) return;
      if (event.pointerType === 'mouse') return;
      if (event.button !== 0 && event.button !== -1) return;

      activePointerId = event.pointerId;
      startX = event.clientX;
      startY = event.clientY;

      if (typeof window !== 'undefined') {
        timerId = window.setTimeout(() => {
          timerId = null;
          activePointerId = null;
          suppressNextClick = true;
          onTrigger();
        }, delayMs);
      }
    },

    move(event: LongPressMoveEvent) {
      if (timerId === null || activePointerId === null) return;
      const dx = event.clientX - startX;
      const dy = event.clientY - startY;
      if (Math.hypot(dx, dy) > tolerancePx) {
        clearTimer();
      }
    },

    end() {
      clearTimer();
    },

    cancel() {
      clearTimer();
    },

    context() {
      clearTimer();
      suppressNextClick = true;
      onTrigger();
    },

    consumeClick(): boolean {
      if (!suppressNextClick) return false;
      suppressNextClick = false;
      return true;
    },

    dispose() {
      clearTimer();
      suppressNextClick = false;
    },
  };
}
