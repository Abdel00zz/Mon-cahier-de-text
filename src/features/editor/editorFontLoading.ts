import type { ContentTypography } from '@/types';
import { activeContentTypography, contentFontRequests } from '@/constants/contentTypography';

type FontLoader = Pick<FontFaceSet, 'load'>;

const pendingLoads = new WeakMap<FontLoader, Map<ContentTypography, Promise<void>>>();

/**
 * Fetches the typefaces of the active content style (titles, body, Arabic and
 * the monospace badges) before the notebook table is shown. The requests run
 * together and are shared by concurrent editor mounts of the same style.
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
  })).then(() => undefined);

  byStyle.set(style, loading);
  void loading.catch(() => byStyle.delete(style));
  return loading;
}
