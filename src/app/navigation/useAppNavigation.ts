import { useCallback, useEffect, useRef, useState } from 'react';
import type { ClassInfo } from '../../types';
import { latestClassOpening } from '../../infrastructure/storage/classOpening';
import { nameClassCardTitle, runViewTransition } from '../../platform/viewTransition';
import { askBeforeLosingInput } from '../../platform/unsavedInput';
import { classRoute, DASHBOARD_HASH, DASHBOARD_ROUTE, HELP_HASH, readAppRoute, scrollKey, SETTINGS_HASH } from './appRoutes';

const isOverlayView = (view: string) => view === 'settings' || view === 'help';
const hashOf = ({ view, activeClass }: { view: string; activeClass: ClassInfo | null }): string =>
  view === 'settings' ? SETTINGS_HASH : view === 'help' ? HELP_HASH : activeClass ? classRoute(activeClass.id) : DASHBOARD_HASH;

/** Page and desktop overlay navigation share their history and scroll ownership. */
export function useAppNavigation(updateClass: (id: string, patch: Partial<ClassInfo>) => boolean,
  markSessionHandled: (id: string | undefined) => void, enabled = true, overlayWorkspaceViews = true) {
  const [initial] = useState(readAppRoute);
  const [route, setRoute] = useState(initial);
  const [settingsOrigin, setSettingsOrigin] = useState(() => isOverlayView(initial.view) ? DASHBOARD_ROUTE : initial);
  const positions = useRef<Record<string, number>>({});
  const animating = useRef<string | null>(null);
  const backgroundRoute = overlayWorkspaceViews && isOverlayView(route.view) ? settingsOrigin : route;
  const saveScroll = useCallback(() => { positions.current[scrollKey(backgroundRoute)] = window.scrollY; }, [backgroundRoute]);

  const resetNavigation = useCallback(() => {
    setSettingsOrigin(DASHBOARD_ROUTE);
    setRoute(DASHBOARD_ROUTE);
    window.history.replaceState({ route: 'dashboard' }, '', DASHBOARD_HASH);
  }, []);

  const handleSelectClass = useCallback((classInfo: ClassInfo) => {
    saveScroll();
    delete positions.current[scrollKey({ view: 'editor', activeClass: classInfo })];
    const openedAt = latestClassOpening(classInfo.lastOpenedAt, new Date().toISOString());
    if (openedAt && openedAt !== classInfo.lastOpenedAt) updateClass(classInfo.id, { lastOpenedAt: openedAt });
    markSessionHandled(classInfo.id);
    const nextRoute = { view: 'editor' as const, activeClass: openedAt ? { ...classInfo, lastOpenedAt: openedAt } : classInfo };
    // Le titre de la carte touchée devient le titre du cahier (élément partagé).
    runViewTransition(() => { setSettingsOrigin(nextRoute); setRoute(nextRoute); },
      { direction: 'forward', before: () => nameClassCardTitle(classInfo.id) });
    window.history.pushState({ route: 'editor', classId: classInfo.id }, '', classRoute(classInfo.id));
  }, [saveScroll, updateClass, markSessionHandled]);

  const handleBackToDashboard = useCallback(() => {
    const classId = backgroundRoute.activeClass?.id ?? route.activeClass?.id;
    markSessionHandled(classId);
    saveScroll();
    runViewTransition(resetNavigation, { direction: 'back', after: () => nameClassCardTitle(classId) });
  }, [backgroundRoute.activeClass?.id, route.activeClass?.id, markSessionHandled, saveScroll, resetNavigation]);

  const handleOpenSettings = useCallback(() => {
    if (route.view === 'settings') return;
    saveScroll();
    if (!isOverlayView(route.view)) setSettingsOrigin(route);
    setRoute({ view: 'settings', activeClass: null });
    window.history.pushState({ route: 'settings' }, '', SETTINGS_HASH);
  }, [route, saveScroll]);

  const handleOpenHelp = useCallback(() => {
    if (route.view === 'help') return;
    saveScroll();
    if (!isOverlayView(route.view)) setSettingsOrigin(route);
    setRoute({ view: 'help', activeClass: null });
    window.history.pushState({ route: 'help' }, '', HELP_HASH);
  }, [route, saveScroll]);

  const handleBackFromSettings = useCallback(() => {
    if (window.history.state?.route === 'settings') window.history.back();
    else if (settingsOrigin.view === 'editor' && settingsOrigin.activeClass) {
      setRoute(settingsOrigin);
      window.history.replaceState({ route: 'editor', classId: settingsOrigin.activeClass.id }, '', classRoute(settingsOrigin.activeClass.id));
    } else handleBackToDashboard();
  }, [handleBackToDashboard, settingsOrigin]);

  const handleBackFromHelp = useCallback(() => {
    if (window.history.state?.route === 'help') window.history.back();
    else if (settingsOrigin.view === 'editor' && settingsOrigin.activeClass) {
      setRoute(settingsOrigin);
      window.history.replaceState({ route: 'editor', classId: settingsOrigin.activeClass.id }, '', classRoute(settingsOrigin.activeClass.id));
    } else handleBackToDashboard();
  }, [handleBackToDashboard, settingsOrigin]);

  /*
   * Une entrée initiale inconnue (ancien lien, hash d’aide ou de notification)
   * est ramenée à l’accueil UNE SEULE FOIS, quand la navigation devient active.
   * Cette normalisation vivait dans l’écouteur d’historique et se rejouait donc
   * à chaque changement de route : elle écrasait aussitôt les liens profonds
   * `#/classe/…` et `#/parametres` que l’application venait de pousser.
   */
  useEffect(() => {
    // Auth owns its hashes until the workspace is available. In particular, do
    // not replace #register/#start during session loading.
    if (!enabled || initial.view !== 'dashboard') return;
    if (window.location.hash !== DASHBOARD_HASH) {
      window.history.replaceState({ route: 'dashboard' }, '', DASHBOARD_HASH);
    }
  }, [enabled, initial.view]);

  useEffect(() => {
    if (!enabled) return;
    const restoreRoute = () => {
      // Saisie en cours : la page ne change pas et la fenêtre pose sa question. L'adresse revient
      // aussitôt ; le second évènement (hashchange) la trouve donc déjà en place et ne redemande rien.
      const here = hashOf(route);
      if (window.location.hash !== here && askBeforeLosingInput()) {
        window.history.pushState({ route: route.view, classId: route.activeClass?.id }, '', here);
        return;
      }
      saveScroll();
      const next = readAppRoute();
      if (isOverlayView(next.view) && !isOverlayView(route.view)) setSettingsOrigin(route);
      else if (!isOverlayView(next.view)) setSettingsOrigin(next);
      if (next.view === 'dashboard' && window.location.hash !== DASHBOARD_HASH) {
        window.history.replaceState({ route: 'dashboard' }, '', DASHBOARD_HASH);
      }
      // popstate et hashchange arrivent ensemble : seule une vraie navigation
      // entre le tableau de bord et un cahier est animée.
      const pageChange = next.view !== route.view || next.activeClass?.id !== route.activeClass?.id;
      const animated = pageChange && !isOverlayView(next.view) && !isOverlayView(route.view);
      const key = `${next.view}:${next.activeClass?.id ?? ''}`;
      if (animating.current === key) return;
      if (!animated) { setRoute(next); return; }
      animating.current = key;
      window.setTimeout(() => { if (animating.current === key) animating.current = null; }, 400);
      const leavingClass = route.activeClass?.id;
      const enteringClass = next.activeClass?.id;
      runViewTransition(() => setRoute(next), next.view === 'dashboard'
        ? { direction: 'back', after: () => nameClassCardTitle(leavingClass) }
        : { direction: 'forward', before: () => nameClassCardTitle(enteringClass) });
    };
    window.addEventListener('popstate', restoreRoute);
    window.addEventListener('hashchange', restoreRoute);
    return () => { window.removeEventListener('popstate', restoreRoute); window.removeEventListener('hashchange', restoreRoute); };
  }, [enabled, route, saveScroll]);

  useEffect(() => {
    if (!enabled) return;
    if ('scrollRestoration' in window.history) window.history.scrollRestoration = 'manual';
    const remembered = positions.current[scrollKey(backgroundRoute)];
    const restore = () => {
      // A contextual destination positions itself once its lazy content is ready.
      if (!overlayWorkspaceViews && document.querySelector('[data-route-focus="true"]')) return;
      window.scrollTo(0, remembered ?? 0);
    };
    const frame = window.requestAnimationFrame(restore);
    // A newly opened notebook positions itself at its latest dated content.
    const timer = backgroundRoute.view === 'editor' && remembered === undefined ? undefined : window.setTimeout(restore, 220);
    return () => { window.cancelAnimationFrame(frame); if (timer !== undefined) window.clearTimeout(timer); };
  }, [enabled, backgroundRoute, overlayWorkspaceViews]);

  return { ...route, backgroundRoute, initialView: initial.view, resetNavigation,
    handleSelectClass, handleBackToDashboard, handleOpenSettings, handleBackFromSettings, handleOpenHelp, handleBackFromHelp };
}
