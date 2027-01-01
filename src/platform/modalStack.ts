// Portals can be siblings in React. Allocate by opening order, not DOM ancestry.
const activeLayers = new Set<number>();
const listeners = new Set<() => void>();

export function acquireModalLayer() {
  const layer = activeLayers.size ? Math.max(...activeLayers) + 1 : 0;
  activeLayers.add(layer);
  for (const listener of listeners) listener();
  return { layer, release: () => { if (activeLayers.delete(layer)) for (const listener of listeners) listener(); } };
}

/** Une fenêtre est-elle ouverte ? Les notifications s'écartent alors de ses boutons. */
export const isModalOpen = (): boolean => activeLayers.size > 0;
export const subscribeModalStack = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};
