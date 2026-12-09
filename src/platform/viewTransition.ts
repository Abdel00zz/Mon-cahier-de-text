import { flushSync } from 'react-dom';

/*
 * Transitions d'écran natives (View Transitions API).
 *
 * Le changement d'écran est rendu de façon synchrone dans la transition :
 * le navigateur capture l'ancien et le nouvel état, puis anime l'axe
 * partagé (glissement court et fondu, 240 ms) défini dans
 * `src/styles/view-transitions.css`. Sans prise en charge, ou si
 * l'utilisateur demande moins de mouvement, l'écran change instantanément.
 */
type NavigationDirection = 'forward' | 'back';

interface TransitionOptions {
  direction?: NavigationDirection;
  /** Prépare l'ancien état (ex. nommer l'élément partagé d'origine). */
  before?: () => void;
  /** Ajuste le nouvel état juste après son rendu (ex. nommer la destination). */
  after?: () => void;
}

type ViewTransitionDocument = Document & {
  startViewTransition?: (update: () => void) => { finished: Promise<void> };
};

const SHARED_TITLE = 'class-title';
const named = new Set<HTMLElement>();

/** Donne le nom partagé au titre d'une carte de classe (origine ou destination). */
export function nameClassCardTitle(classId: string | undefined) {
  if (!classId || typeof document === 'undefined') return;
  const title = document.querySelector<HTMLElement>(`[data-class-id="${CSS.escape(classId)}"] .class-card__title`);
  if (!title) return;
  title.style.viewTransitionName = SHARED_TITLE;
  named.add(title);
}

function clearNames() {
  for (const element of named) element.style.viewTransitionName = '';
  named.clear();
}

export function prefersInstantNavigation() {
  if (typeof window === 'undefined') return true;
  const doc = document as ViewTransitionDocument;
  return typeof doc.startViewTransition !== 'function'
    || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
}

export function runViewTransition(update: () => void, { direction = 'forward', before, after }: TransitionOptions = {}) {
  if (prefersInstantNavigation()) { update(); return; }
  const doc = document as ViewTransitionDocument;
  const root = document.documentElement;
  root.dataset.navDirection = direction;
  before?.();
  try {
    const transition = doc.startViewTransition!(() => {
      clearNames();
      flushSync(update);
      after?.();
    });
    void transition.finished.catch(() => undefined).finally(() => {
      clearNames();
      delete root.dataset.navDirection;
    });
  } catch {
    clearNames();
    delete root.dataset.navDirection;
    update();
  }
}
