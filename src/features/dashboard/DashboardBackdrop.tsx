import { useEffect, useRef } from 'react';
import { useDeferredReady } from '@/hooks/useDeferredReady';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { startDotField } from './dotField';
import './dashboardBackdrop.css';

/**
 * Fond du tableau de bord : une grille de points fins qu'une vague lente
 * traverse. Grille fixe si l'appareil demande moins d'animations.
 * Les classes s'affichent d'abord ; les points apparaissent au premier temps mort.
 * Purement décoratif : aucune cible, aucun texte, ignoré des lecteurs d'écran.
 */
export function DashboardBackdrop() {
  const host = useRef<HTMLDivElement>(null);
  const ready = useDeferredReady();
  const still = useMediaQuery('(prefers-reduced-motion: reduce)');
  useEffect(() => ready && host.current ? startDotField(host.current, !still) : undefined, [ready, still]);
  return <div ref={host} className="dashboard-backdrop" aria-hidden="true" />;
}
