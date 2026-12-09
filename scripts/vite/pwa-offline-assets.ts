import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import type { Plugin } from 'vite';

/**
 * Fontes des styles typographiques facultatifs (Réglages › Apparence) :
 * chargées à la demande quand le style est choisi, puis gardées par le cache
 * d'exécution du service worker. Les polices de l'interface, du style par
 * défaut (Jakarta & Inter) et JetBrains Mono restent pré-téléchargées. Les
 * instances statiques du papier (`printFonts.css`, « …-400-normal ») suivent
 * le même chemin : hors ligne, le PDF retombe sur les faces de l'écran.
 */
const ON_DEMAND_FONT = /^assets\/(?:(?:fira-sans|dm-sans|outfit|manrope|source-serif-4|source-sans-3|geist|cairo|readex-pro)-.*|[a-z0-9-]+-[1-9]00-(?:normal|italic)-[\w-]+)\.woff2$/;

export const isPrecachedAsset = (file: string) => !ON_DEMAND_FONT.test(file);

/** Bundle the same offline application and course data used by the native build. */
export function pwaOfflineAssets(): Plugin {
  let outDir: string;
  return {
    name: 'pwa-offline-assets',
    apply: 'build',
    configResolved(config) { outDir = path.resolve(config.root, config.build.outDir); },
    writeBundle() {
      const files: string[] = [];
      const collect = (directory: string) => {
        if (!fs.existsSync(path.join(outDir, directory))) return;
        for (const entry of fs.readdirSync(path.join(outDir, directory), { withFileTypes: true })) {
          const relative = path.posix.join(directory, entry.name);
          if (entry.isDirectory()) collect(relative);
          else files.push(relative);
        }
      };
      // Les captures du guide ne sont affichées nulle part : elles ne sont pas pré-téléchargées.
      for (const directory of ['assets', 'contenus', 'fonts', 'icons']) collect(directory);
      for (const name of fs.readdirSync(outDir)) {
        if (/\.(?:ttf|otf|json|svg|webmanifest)$/i.test(name) && name !== 'version.json') files.push(name);
      }
      const precached = files.filter(isPrecachedAsset).sort();
      const hash = createHash('sha256');
      const workerPath = path.join(outDir, 'sw.js');
      const workerSource = fs.readFileSync(workerPath, 'utf8');
      // Worker-only updates need a new cache: a failed install must not delete
      // the shell currently serving an installed app.
      hash.update('sw.js').update(workerSource);
      for (const name of ['index.html', ...precached]) {
        hash.update(name).update(fs.readFileSync(path.join(outDir, name)));
      }
      const worker = workerSource
        .replace("const BUILD_ID = 'development';", `const BUILD_ID = '${hash.digest('hex').slice(0, 16)}';`)
        .replace('const BUILD_ASSETS = [];', `const BUILD_ASSETS = ${JSON.stringify(precached.map(file => `/${file}`))};`);
      fs.writeFileSync(workerPath, worker);
      this.info(`PWA: ${precached.length} resources prepared for offline use.`);
    },
  };
}
