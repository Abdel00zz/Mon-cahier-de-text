/** Budget d'alerte par chunk non compressé (kB). Référence unique du projet. */
const CHUNK_WARN_LIMIT_KB = 320;

const vendorGroups: Array<{ chunk: string; test: RegExp }> = [
  { chunk: 'react', test: /[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/ },
  { chunk: 'radix', test: /[\\/]node_modules[\\/](@radix-ui|@floating-ui|react-remove-scroll|react-remove-scroll-bar|aria-hidden|react-style-singleton|use-callback-ref|use-sidecar|get-nonce)[\\/]/ },
  { chunk: 'math', test: /[\\/]node_modules[\\/]katex[\\/]/ },
  { chunk: 'ui', test: /[\\/]node_modules[\\/](framer-motion|motion|motion-dom|motion-utils|lucide-react|react-modal-sheet)[\\/]/ },
];

const manualChunks = (id: string): string | undefined => {
  const normalized = id.replace(/\\/g, '/');

  if (!normalized.includes('/node_modules/')) {
    if (normalized.includes('/src/i18n/')) return 'i18n';
    return undefined;
  }

  for (const { chunk, test } of vendorGroups) {
    if (test.test(id)) return chunk;
  }
  return undefined;
};

export const BUNDLE_OPTIMIZATION = {
  MANUAL_CHUNKS: manualChunks,
  CHUNK_WARN_LIMIT_KB,
};
