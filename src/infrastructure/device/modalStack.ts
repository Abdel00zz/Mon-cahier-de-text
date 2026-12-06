const activeLayers = new Set<number>();
let nextLayerId = 1;

export function acquireModalLayer(): { layer: number; release: () => void } {
  const id = nextLayerId++;
  activeLayers.add(id);
  const layer = activeLayers.size;
  let released = false;

  return {
    layer,
    release: () => {
      if (released) return;
      released = true;
      activeLayers.delete(id);
    },
  };
}
