import { lazy, type ComponentType, type LazyExoticComponent } from 'react';

// `any` : même contrainte que React.lazy ; les propriétés restent déduites du composant chargé.
type AnyComponent = ComponentType<any>;
export type InstantLazy<T extends AnyComponent> = LazyExoticComponent<T> & { preload: () => Promise<unknown> };

/**
 * `React.lazy` sans attente quand le module est déjà là.
 *
 * `lazy` rend toujours une promesse, donc suspend même pour un module chargé
 * d'avance ; et React garde alors l'écran d'attente au moins 300 ms. Ici, un
 * module préparé (`preload`) est rendu dans la foulée, sans écran d'attente.
 * Un préchargement manqué est oublié : l'ouverture le redemandera.
 */
export function instantLazy<T extends AnyComponent>(load: () => Promise<T>): InstantLazy<T> {
  let ready: { default: T } | undefined;
  let pending: Promise<{ default: T }> | undefined;
  const preload = () => pending ??= load().then(
    component => (ready = { default: component }),
    error => { pending = undefined; throw error; },
  );
  const Component = lazy<T>(() => {
    const module = ready;
    // Un « thenable » déjà résolu : React lit la valeur sans suspendre.
    return module
      ? { then: (resolve: (value: { default: T }) => unknown) => { resolve(module); } } as unknown as Promise<{ default: T }>
      : preload();
  });
  return Object.assign(Component, { preload });
}
