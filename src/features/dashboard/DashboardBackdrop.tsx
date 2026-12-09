import './dashboardBackdrop.css';

/**
 * Fond du tableau de bord : un dégradé maillé très lent, teinté par le thème.
 * Trois halos flous dérivent derrière les cartes (transform seulement), se figent
 * si l'appareil demande moins d'animations et disparaissent à l'impression.
 * Purement décoratif : aucune cible, aucun texte, ignoré des lecteurs d'écran.
 */
export function DashboardBackdrop() {
  return (
    <div className="dashboard-backdrop" aria-hidden="true">
      <span className="dashboard-backdrop__halo dashboard-backdrop__halo--a" />
      <span className="dashboard-backdrop__halo dashboard-backdrop__halo--b" />
      <span className="dashboard-backdrop__halo dashboard-backdrop__halo--c" />
    </div>
  );
}
