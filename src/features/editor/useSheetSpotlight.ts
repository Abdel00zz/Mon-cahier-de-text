import { useEffect, type RefObject } from 'react';

/**
 * Lueur douce suivant le pointeur sur la feuille éditoriale (pointeur fin et
 * mouvement actif uniquement, zéro re-rendu React, cadencée sur rAF).
 */
export function useSheetSpotlight(sheetRef: RefObject<HTMLDivElement | null>, mounted: boolean): void {
  useEffect(() => {
    if (!mounted) return;
    const sheet = sheetRef.current;
    if (!sheet || typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const fineMotion = window.matchMedia('(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)');
    if (!fineMotion.matches) return;
    let frame = 0;
    let x = 0;
    let y = 0;
    const onMove = (event: PointerEvent) => {
      if (event.pointerType === 'touch') return;
      const rect = sheet.getBoundingClientRect();
      x = event.clientX - rect.left;
      y = event.clientY - rect.top;
      if (!frame) {
        frame = window.requestAnimationFrame(() => {
          sheet.style.setProperty('--sheet-mx', `${Math.round(x)}px`);
          sheet.style.setProperty('--sheet-my', `${Math.round(y)}px`);
          sheet.dataset.sheetLit = 'true';
          frame = 0;
        });
      }
    };
    const onLeave = () => {
      if (frame) {
        window.cancelAnimationFrame(frame);
        frame = 0;
      }
      delete sheet.dataset.sheetLit;
    };
    sheet.addEventListener('pointermove', onMove, { passive: true });
    sheet.addEventListener('pointerleave', onLeave, { passive: true });
    return () => {
      onLeave();
      sheet.removeEventListener('pointermove', onMove);
      sheet.removeEventListener('pointerleave', onLeave);
    };
  }, [sheetRef, mounted]);
}
