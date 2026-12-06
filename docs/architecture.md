# Architecture

## Arborescence racine

```text
.github/  api/  docs/  public/  scripts/  server/  src/  tests/
AGENTS.md  README.md  LICENSE
package.json  package-lock.json  tsconfig.json  vite.config.ts  vercel.json  components.json
index.html  admin.html
firebase.json  .firebaserc  .editorconfig  .env.example  .gitattributes  .gitignore
```

| Dossier | Rôle |
| --- | --- |
| `src/` | Code client (application enseignant et console d’administration) |
| `api/` | Fonctions serverless Vercel ; code serveur partagé dans `api/_lib/` (y compris `api/_lib/admin/` et `api/_lib/firebase/`) |
| `server/` | Serveur de développement Vite (`server/index.ts`) et simulations locales (`server/dev/mockApi.ts`) |
| `public/` | Fichiers statiques servis tels quels (`sw.js`, manifestes PWA, contenus, bulletins, polices, icônes, guide) |
| `scripts/` | Outils classés par rôle : `assets/`, `benchmarks/`, `firebase/`, `preview/`, `quality/`, `release/`, `validation/`, `vite/` |
| `tests/` | Suites de tests organisées par domaine (`api/`, etc.) avec lanceur récursif `tests/run-all.mjs` |
| `docs/` | Documentation active (`README.md`, `architecture.md`, `routes.md`) et historique (`archive/`) |
| `.github/` | Intégration continue et Dependabot |

## Organisation de `src/` (11 dossiers)

| Dossier | Rôle |
| --- | --- |
| `src/admin/` | Console d’administration compilée séparément (`admin.html`) |
| `src/app/` | Coque d’application, `navigation/`, `providers/`, `state/`, `SyncStrip.tsx`, `useCommandPaletteStore.ts` |
| `src/components/` | Primitives UI partagées (`components/ui/`, dont `typography/`) sans dépendance aux écrans |
| `src/domain/` | Logique métier pure (`assistant/`, `calendar/`, `classes/`, `evaluations/`, `messages/`, `notebook/`, `notifications/`, `sync/`, `validation/`) sans React |
| `src/features/` | Écrans métier (`assistant/`, `auth/`, `dashboard/`, `editor/`, `evaluations/`, `guide/`, `messages/`, `settings/`) |
| `src/hooks/` | Hooks React génériques partagés |
| `src/i18n/` | Contexte de langue et tables de traduction (`messages/`) FR / EN / AR |
| `src/infrastructure/` | Stockage local, synchronisation, push, impression et adaptateurs appareil (`device/`) |
| `src/lib/` | Utilitaires transverses, configuration (`config/`) et constantes (`constants/`) |
| `src/styles/` | Feuilles de style globales, jetons et surfaces |
| `src/types/` | Types TypeScript partagés (`index.ts`, `common.ts`, `account.ts`) |

## Règles d’architecture vérifiées automatiquement

- `npm run check:architecture` vérifie :
  1. la liste blanche stricte à la racine et dans `src/` ;
  2. l’absence d’imports depuis `src/domain/` vers React ou l’interface (`features/`, `components/`, `admin/`, `app/`) ;
  3. l’absence d’imports depuis `src/components/ui/` vers un écran (`features/`, `admin/`, `app/`) ;
  4. l’absence d’imports client vers `api/`.
- `npm run check:api` importe directement les 7 modules de `api/*.ts` en Node ESM pour garantir la résolution des extensions `.js`.
- `npm run quality` contrôle les plafonds de taille (`scripts/quality/baselines/file-size-baseline.json`), l’absence de cycles d’imports et le code mort.
- `npm run check:bundle` vérifie les budgets gzippés sur `dist/assets` (`scripts/validation/check-bundle-budget.mjs`).
- `npm run check:headers` contrôle les en-têtes de sécurité HTTP déclarés dans `vercel.json`.
