import { useLayoutEffect, type RefObject } from 'react';

/**
 * Publie la hauteur de l'en-tête collant de l'éditeur dans `--editor-head-h`,
 * sur `[data-editor-root]` : les tuiles de date et les remarques collantes
 * s'arrêtent juste sous la barre d'outils, quelle que soit sa hauteur.
 */
export function useStickyHeadHeight(anchor: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const head = anchor.current?.closest<HTMLElement>('.editor-sticky-head');
    const root = head?.closest<HTMLElement>('[data-editor-root]');
    if (!head || !root || typeof ResizeObserver === 'undefined') return;
    const publish = () => root.style.setProperty('--editor-head-h', `${Math.round(head.getBoundingClientRect().height)}px`);
    publish();
    const observer = new ResizeObserver(publish);
    observer.observe(head);
    return () => {
      observer.disconnect();
      root.style.removeProperty('--editor-head-h');
    };
  }, [anchor]);
}
