export interface LongPressStartEvent {
  pointerId: number;
  pointerType: string;
  isPrimary: boolean;
  button: number;
  clientX: number;
  clientY: number;
}

export interface LongPressMoveEvent {
  pointerId: number;
  clientX: number;
  clientY: number;
}

export function createLongPress(onLongPress: () => void, delayMs = 460) {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let activePointerId: number | null = null;
  let originX = 0;
  let originY = 0;
  let triggered = false;

  const clearTimer = () => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    activePointerId = null;
  };

  return {
    start(event: LongPressStartEvent) {
      if (!event.isPrimary || (event.pointerType === 'mouse' && event.button !== 0)) return;
      clearTimer();
      triggered = false;
      activePointerId = event.pointerId;
      originX = event.clientX;
      originY = event.clientY;
      timer = setTimeout(() => {
        timer = null;
        triggered = true;
        onLongPress();
      }, delayMs);
    },
    move(event: LongPressMoveEvent) {
      if (activePointerId !== event.pointerId || timer === null) return;
      const dx = event.clientX - originX;
      const dy = event.clientY - originY;
      if (Math.hypot(dx, dy) > 10) clearTimer();
    },
    end() {
      clearTimer();
    },
    cancel() {
      clearTimer();
    },
    context() {
      clearTimer();
      triggered = true;
      onLongPress();
    },
    consumeClick() {
      if (!triggered) return false;
      triggered = false;
      return true;
    },
    dispose() {
      clearTimer();
    },
  };
}
