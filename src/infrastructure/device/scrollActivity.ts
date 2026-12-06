export function createScrollActivity(idleDelayMs = 140) {
  let timerId: number | null = null;
  let scrolling = false;
  let activeTouches = 0;

  const clear = () => {
    if (timerId !== null && typeof window !== 'undefined') {
      window.clearTimeout(timerId);
    }
    timerId = null;
  };

  return {
    move(): void {
      scrolling = true;
      clear();
      if (typeof window !== 'undefined') {
        timerId = window.setTimeout(() => {
          timerId = null;
          scrolling = false;
        }, idleDelayMs);
      }
    },

    touch(touchCount: number): void {
      activeTouches = Math.max(0, touchCount);
    },

    reset(): void {
      clear();
      scrolling = false;
      activeTouches = 0;
    },

    isActive(): boolean {
      return scrolling || activeTouches > 0;
    },
  };
}
