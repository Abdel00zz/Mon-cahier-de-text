import type { Plugin } from 'vite';

/**
 * Le tableau de bord est un module à part : sans indication, le navigateur ne le
 * demande qu'après avoir téléchargé, lu et exécuté le cœur de l'application. La
 * page l'annonce dès l'en-tête ; les deux téléchargements se font ensemble.
 */
export function startupPreload(page: string, entry: string): Plugin {
  return {
    name: 'startup-preload',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(html, { bundle, filename }) {
        if (!bundle || !filename.endsWith(page)) return;
        const chunks = Object.values(bundle).flatMap(item => item.type === 'chunk' ? [item] : []);
        const byFile = new Map(chunks.map(chunk => [chunk.fileName, chunk]));
        const root = chunks.find(chunk => chunk.facadeModuleId?.replace(/\\/g, '/').endsWith(entry));
        if (!root) throw new Error(`startup-preload : ${entry} introuvable`);
        const scripts = new Set<string>();
        const styles = new Set<string>();
        const visit = (file: string) => {
          const chunk = byFile.get(file);
          if (!chunk || scripts.has(file)) return;
          scripts.add(file);
          chunk.viteMetadata?.importedCss.forEach(css => styles.add(css));
          chunk.imports.forEach(visit);
        };
        visit(root.fileName);
        const link = (file: string, attrs: Record<string, string | boolean>) => html.includes(file) ? [] : [{ tag: 'link', attrs: { ...attrs, href: `/${file}` }, injectTo: 'head' as const }];
        return [
          ...[...scripts].flatMap(file => link(file, { rel: 'modulepreload', crossorigin: true })),
          ...[...styles].flatMap(file => link(file, { rel: 'preload', as: 'style', crossorigin: true })),
        ];
      },
    },
  };
}
