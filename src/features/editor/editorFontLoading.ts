type FontLoader = Pick<FontFaceSet, 'load'>;

const EDITOR_FONT_REQUESTS = [
  { descriptor: '400 16px "Inter Variable"', sample: 'Notebook' },
  { descriptor: '600 16px "Plus Jakarta Sans Variable"', sample: 'Chapitre 1' },
  { descriptor: '400 16px "IBM Plex Sans Arabic"', sample: 'دفتر النصوص' },
  { descriptor: '600 16px "Alexandria Variable"', sample: 'الفصل الأول' },
  { descriptor: '600 14px "JetBrains Mono Variable"', sample: 'EXO 01' },
] as const;

const pendingLoads = new WeakMap<FontLoader, Promise<void>>();

/**
 * Fetches the exact typefaces used by the notebook before its table is shown.
 * The requests run together and are shared by concurrent editor mounts.
 */
export function preloadEditorFonts(fontSet: FontLoader | undefined =
  typeof document === 'undefined' ? undefined : document.fonts): Promise<void> {
  if (!fontSet) return Promise.resolve();

  const pending = pendingLoads.get(fontSet);
  if (pending) return pending;

  const loading = Promise.all(EDITOR_FONT_REQUESTS.map(async ({ descriptor, sample }) => {
    const loadedFaces = await fontSet.load(descriptor, sample);
    if (loadedFaces.length === 0) {
      throw new Error(`No editor font face matched "${descriptor}"`);
    }
  })).then(() => undefined);

  pendingLoads.set(fontSet, loading);
  void loading.catch(() => pendingLoads.delete(fontSet));
  return loading;
}
