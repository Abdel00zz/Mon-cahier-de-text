import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { BUNDLE_OPTIMIZATION } from './scripts/vite/optimization';
import { modernMathFonts, pruneLegacyMathFonts } from './scripts/vite/modern-math-fonts';
import { premiumPerformancePlugin } from './scripts/vite/performance-plugin';
import { pwaOfflineAssets } from './scripts/vite/pwa-offline-assets';
import { versionFile } from './scripts/vite/version-file';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig(({ command, mode }) => {
  if (command === 'build' && mode === 'production') {
    process.env.NODE_ENV = 'production';
  }
  return ({
  plugins: [
    react(),
    tailwindcss(),
    pruneLegacyMathFonts(),
    premiumPerformancePlugin({ report: mode === 'analyze' }),
    pwaOfflineAssets(),
    versionFile(),
  ],
  css: {
    postcss: {
      plugins: [modernMathFonts()],
    },
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
    },
  },
  server: {
    host: '0.0.0.0',
    port: 3000,
    allowedHosts: true,
  },
  build: {
    chunkSizeWarningLimit: BUNDLE_OPTIMIZATION.CHUNK_WARN_LIMIT_KB,
    rollupOptions: {
      input: {
        main: path.resolve(__dirname, 'index.html'),
        admin: path.resolve(__dirname, 'admin.html'),
      },
      output: {
        manualChunks: BUNDLE_OPTIMIZATION.MANUAL_CHUNKS,
      },
    },
  },
  });
});
