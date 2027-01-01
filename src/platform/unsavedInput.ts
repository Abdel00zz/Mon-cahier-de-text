/**
 * Fenêtres contenant une saisie non enregistrée. Le bouton « retour » du téléphone et le
 * rechargement ne passent par aucun bouton de la fenêtre : ils consultent ce registre.
 */
const guards: Array<() => void> = [];

const warnBeforeUnload = (event: BeforeUnloadEvent) => {
  event.preventDefault();
  // Encore exigé par les navigateurs qui ignorent `preventDefault` ici.
  event.returnValue = '';
};

/** `ask` ouvre la question « garder votre saisie ? ». Renvoie la fonction de retrait. */
export function guardUnsavedInput(ask: () => void): () => void {
  guards.push(ask);
  if (guards.length === 1 && typeof window !== 'undefined') window.addEventListener('beforeunload', warnBeforeUnload);
  return () => {
    const index = guards.indexOf(ask);
    if (index >= 0) guards.splice(index, 1);
    if (!guards.length && typeof window !== 'undefined') window.removeEventListener('beforeunload', warnBeforeUnload);
  };
}

/** La fenêtre du dessus pose sa question. `false` : aucune saisie en cours, la navigation continue. */
export function askBeforeLosingInput(): boolean {
  const ask = guards.at(-1);
  ask?.();
  return Boolean(ask);
}
