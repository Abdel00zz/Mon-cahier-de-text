export function isNetworkOnline(): boolean {
  return typeof navigator === 'undefined' || navigator.onLine !== false;
}

/**
 * Abonnement aux changements de connectivité (événements `online`/`offline`
 * du navigateur) : un composant qui affiche l'état du
 * réseau doit se réévaluer au retour de la connexion, pas au prochain rendu.
 */
export function subscribeNetworkStatus(listener: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener('online', listener);
  window.addEventListener('offline', listener);
  return () => {
    window.removeEventListener('online', listener);
    window.removeEventListener('offline', listener);
  };
}
