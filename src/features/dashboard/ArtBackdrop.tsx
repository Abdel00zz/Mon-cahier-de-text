import './artBackdrop.css';

/**
 * Fond d'atelier du tableau de bord : taches d'aquarelle et trame de points,
 * teintées par la palette harmonique des classes (`computeDynamicCanvasStyle`).
 * La classe en séance pèse plus lourd dans la palette : le fond change de
 * couleur avec la journée de l'enseignant.
 *
 * Purement décoratif (aria-hidden, aucun événement), en CSS uniquement :
 * transformations animées sur le GPU, aucun filtre de flou, mouvement coupé
 * pour `prefers-reduced-motion`, en impression et quand l'app est masquée.
 */
export function ArtBackdrop() {
  return (
    <div className="art-backdrop" aria-hidden="true">
      <span className="art-blot art-blot--zenith" />
      <span className="art-blot art-blot--nadir" />
      <span className="art-blot art-blot--horizon" />
      <span className="art-splatter" />
      <span className="art-dots art-dots--north" />
      <span className="art-dots art-dots--south" />
    </div>
  );
}
