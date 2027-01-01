import fs from 'node:fs';
import path from 'node:path';
import type { Plugin } from 'vite';

/**
 * Identité d'une publication : numéro de version + commit publié.
 * Une application laissée ouverte compare cette valeur à `/version.json` ; avec
 * le seul numéro du paquet, deux publications de suite passaient pour la même et
 * l'ancienne restait à l'écran. Republier le même commit ne recharge personne.
 */
export function buildVersion(version: string, env: NodeJS.ProcessEnv = process.env, now: () => number = Date.now): string {
  const commit = (env.VERCEL_GIT_COMMIT_SHA ?? env.GITHUB_SHA ?? '').trim().slice(0, 12);
  return `${version}+${commit || now().toString(36)}`;
}

export function versionFile(version: string): Plugin {
  let outDir: string;
  return {
    name: 'version-file',
    apply: 'build',
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir);
    },
    closeBundle() {
      fs.mkdirSync(outDir, { recursive: true });
      fs.writeFileSync(path.join(outDir, 'version.json'), `${JSON.stringify({ version, builtAt: new Date().toISOString() }, null, 2)}\n`);
      this.info(`version.json : ${version}`);
    },
  };
}
