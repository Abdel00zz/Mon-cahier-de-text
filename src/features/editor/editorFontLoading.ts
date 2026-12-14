import type { ContentTypography } from '@/types';
import { activeContentTypography, contentFontRequests } from '@/constants/contentTypography';

type FontLoader = Pick<FontFaceSet, 'load'> & Partial<Pick<FontFaceSet, 'check'>>;

const pendingLoads = new WeakMap<FontLoader, Map<ContentTypography, Promise<void>>>();
const loadedStyles = new WeakMap<FontLoader, Set<ContentTypography>>();

/**
 * Synchronous check: returns true when the active typography faces are already
 * in memory (either via an earlier preload or reported ready by `document.fonts`).
 */
export function areEditorFontsLoaded(
  fontSet: FontLoader | undefined = typeof document === 'undefined' ? undefined : document.fonts,
  style: ContentTypography = activeContentTypography(),
): boolean {
  if (!fontSet) return true;
  if (loadedStyles.get(fontSet)?.has(style)) return true;
  if (typeof fontSet.check !== 'function') return false;
  return contentFontRequests(style).every(({ descriptor, sample }) => {
    try {
      return fontSet.check!(descriptor, sample);
    } catch {
      return false;
    }
  });
}

/**
 * Fetches the typefaces of the active content style (titles, body, Arabic and
 * the monospace badges) in parallel. Requests are shared by concurrent mounts
 * and pre-warmed during idle time so opening a notebook never flashes a loader.
 */
export function preloadEditorFonts(
  fontSet: FontLoader | undefined = typeof document === 'undefined' ? undefined : document.fonts,
  style: ContentTypography = activeContentTypography(),
): Promise<void> {
  if (!fontSet) return Promise.resolve();

  let byStyle = pendingLoads.get(fontSet);
  if (!byStyle) pendingLoads.set(fontSet, byStyle = new Map());
  const pending = byStyle.get(style);
  if (pending) return pending;

  const loading = Promise.all(contentFontRequests(style).map(async ({ descriptor, sample }) => {
    const loadedFaces = await fontSet.load(descriptor, sample);
    if (loadedFaces.length === 0) {
      throw new Error(`No editor font face matched "${descriptor}"`);
    }
  })).then(() => {
    let ready = loadedStyles.get(fontSet);
    if (!ready) loadedStyles.set(fontSet, ready = new Set());
    ready.add(style);
  });

  byStyle.set(style, loading);
  void loading.catch(() => byStyle.delete(style));
  return loading;
}
