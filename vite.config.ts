import path from 'path';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { BUNDLE_OPTIMIZATION } from './scripts/vite/optimization';
import { premiumPerformancePlugin } from './scripts/vite/performance-plugin';
import { pwaOfflineAssets } from './scripts/vite/pwa-offline-assets';
import { startupPreload } from './scripts/vite/startup-preload';
import { buildVersion, versionFile } from './scripts/vite/version-file';
import { modernMathFonts, pruneLegacyMathFonts } from './scripts/vite/modern-math-fonts';

const PROJECT_ROOT = path.dirname(fileURLToPath(import.meta.url));
const PACKAGE_VERSION = (JSON.parse(readFileSync(path.join(PROJECT_ROOT, 'package.json'), 'utf8')) as { version: string }).version;
// Une identité par publication : la page et `/version.json` portent la même.
const BUILD_VERSION = buildVersion(PACKAGE_VERSION);

export default defineConfig(({ mode }) => {
    const entries: Record<string, string> = {
        main: path.resolve(PROJECT_ROOT, 'index.html'),
        admin: path.resolve(PROJECT_ROOT, 'admin.html'),
    };
    const env = loadEnv(mode, '.', '');
    const port = Number(process.env.PORT || env.PORT) || 3000;
    return {
        define: {
            // Version de la page utilisée par le contrôle de mise à jour.
            __APP_VERSION__: JSON.stringify(BUILD_VERSION),
        },
        server: {
            port,
            host: true,
            strictPort: false,
            allowedHosts: true,
            hmr: false,
            watch: { ignored: ['**/tmp/**', '**/artifacts/**'] },
        },
        plugins: [
            react(),
            tailwindcss(),
            pruneLegacyMathFonts(),
            pwaOfflineAssets(),
            startupPreload('index.html', '/src/features/dashboard/Dashboard.tsx'),
            versionFile(BUILD_VERSION),
            premiumPerformancePlugin({ report: mode === 'analyze', strict: mode === 'analyze' }),
        ],
        resolve: {
            alias: {
                '@': path.resolve(PROJECT_ROOT, 'src')
            }
        },
        css: { postcss: { plugins: [modernMathFonts()] } },
        build: {
            minify: 'terser',
            outDir: 'dist',
            assetsDir: 'assets',
            emptyOutDir: true,
            // Un seul budget fait foi (build/optimization.ts) : le seuil de
            // Rollup et celui du plugin ne peuvent plus diverger.
            chunkSizeWarningLimit: BUNDLE_OPTIMIZATION.CHUNK_WARN_LIMIT_KB,
            rollupOptions: {
                input: entries,
                output: {
                    manualChunks: BUNDLE_OPTIMIZATION.MANUAL_CHUNKS
                }
            }
        }
    };
});
