import { classifyScreen, screenTextScale } from '../domain/display/screenProfile';

/**
 * Détection dynamique de l'écran : pose sur `<html>` le profil (`data-screen`)
 * et le facteur de texte continu (`--screen-text-scale`). Les feuilles de style
 * (`styles/screen-profile.css`) en déduisent la base typographique du cahier.
 *
 * Recalculé à chaque changement réel (redimensionnement, rotation, pointeur),
 * une fois par image au plus, sans jamais réécrire une valeur inchangée.
 */
const readPrimaryTouch = (): boolean => {
    if (typeof window.matchMedia !== 'function') return navigator.maxTouchPoints > 0;
    if (window.matchMedia('(pointer: coarse)').matches) return true;
    // iPadOS annonce parfois `pointer: fine` ; sans survol possible, l'appareil reste tactile.
    return navigator.maxTouchPoints > 0 && !window.matchMedia('(hover: hover)').matches;
};

export const initScreenProfile = (): (() => void) => {
    const root = document.documentElement;
    let frame: number | null = null;

    const apply = () => {
        frame = null;
        // Largeur de mise en page : stable pendant un pinch-zoom (contrairement à innerWidth).
        const width = root.clientWidth || window.innerWidth;
        const height = window.innerHeight;
        const profile = classifyScreen({ width, height, touch: readPrimaryTouch() });
        const scale = String(screenTextScale(profile, width));
        if (root.dataset.screen !== profile) root.dataset.screen = profile;
        if (root.style.getPropertyValue('--screen-text-scale') !== scale) root.style.setProperty('--screen-text-scale', scale);
    };
    const schedule = () => { if (frame === null) frame = window.requestAnimationFrame(apply); };

    apply();
    window.addEventListener('resize', schedule);
    window.addEventListener('orientationchange', schedule);
    const pointer = typeof window.matchMedia === 'function' ? window.matchMedia('(pointer: coarse)') : null;
    pointer?.addEventListener('change', schedule);

    return () => {
        window.removeEventListener('resize', schedule);
        window.removeEventListener('orientationchange', schedule);
        pointer?.removeEventListener('change', schedule);
        if (frame !== null) window.cancelAnimationFrame(frame);
    };
};
