export function createScrollActivity(cooldownMs = 180) {
  let activeUntil = 0;
  let activeTouches = 0;

  return {
    move() {
      activeUntil = Date.now() + cooldownMs;
    },
    touch(count: number) {
      activeTouches = count;
      if (count > 0) activeUntil = Date.now() + cooldownMs;
    },
    isActive(): boolean {
      return activeTouches > 0 || Date.now() < activeUntil;
    },
    reset() {
      activeTouches = 0;
      activeUntil = 0;
    },
  };
}
