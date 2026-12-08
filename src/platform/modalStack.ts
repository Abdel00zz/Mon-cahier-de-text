let topLayer = 0;

export function acquireModalLayer(): { layer: number; release: () => void } {
  topLayer += 1;
  const layer = topLayer;
  let released = false;
  return {
    layer,
    release: () => {
      if (released) return;
      released = true;
      if (topLayer === layer) topLayer = Math.max(0, topLayer - 1);
    },
  };
}
