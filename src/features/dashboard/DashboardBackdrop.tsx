import { useState } from 'react';
import { dayLight } from './dayLight';
import './dashboardBackdrop.css';

/**
 * Fond du tableau de bord : la page d'un cahier sous une lumière douce.
 * La lumière suit l'heure (matin, journée, soir), la réglure Seyès apparaît dans
 * un coin et s'efface vers les classes. Un seul calque peint une fois ; seule une
 * lueur dérive, et uniquement à la souris : le téléphone ne dépense rien.
 * Purement décoratif : aucune cible, aucun texte, ignoré des lecteurs d'écran.
 */
export function DashboardBackdrop() {
  const [light] = useState(() => dayLight(new Date().getHours()));
  return (
    <div className="dashboard-backdrop" data-light={light} aria-hidden="true">
      <span className="dashboard-backdrop__ruling" />
      <span className="dashboard-backdrop__glow" />
    </div>
  );
}
