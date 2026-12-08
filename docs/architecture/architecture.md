# Architecture — Mon Cahier de Textes

Application offline-first du cahier de textes de l'enseignant marocain :
React 19 + Vite + TypeScript, synchronisation cloud (Vercel + Firebase +
Upstash Redis), application web installable (PWA) avec Web Push.

## Couches

- `src/domain/` — logique métier pure (notebook, calendar, evaluations,
  sync, assistant) : aucun import React, testable sans navigateur.
- `src/infrastructure/` — stockage, réseau, push, sync cloud.
- `src/features/` — écrans (editor, dashboard, evaluations, settings, auth,
  guide, assistant).
- `src/components/ui/` — design system réutilisable (Radix + Tailwind v4).
- `src/platform/` — API web (fetch, réseau, pastille), installation PWA, planification mobile.
- `api/` — fonctions serverless Vercel (auth, sync, admin, messages,
  calendar, notify, official-events) + `api/_lib/` (validation, Firebase
  Admin, Redis, écriture atomique, auth scrypt + cookie HttpOnly).
- `server/` — serveur de développement Express avec API mockée
  (`scripts/server/mockApi.ts`).
- `public/sw.js` — service worker (précache, réécrit au build par
  `scripts/vite/pwa-offline-assets.ts`).

## Documents vivants

- Le contrat tableau ↔ évaluations :
  [`workflow-evaluations.md`](./workflow-evaluations.md) — il évolue dans le
  même lot que `notebookSyncBridge.ts` et `tests/domain/test-evaluations-capture.ts`.
- La feuille de route technique (socle, front moderne, Rust/WASM et backend) :
  [`ROADMAP.md`](../ROADMAP.md) — phases, critères de sortie, métriques et périmètre exclu.

## Qualité

- `npm run check` — secrets, en-têtes, données, architecture (tsc
  `--noUnusedLocals` + `check-architecture`), budget de bundle, knip, i18n.
- `npm test` — suites Node regroupées par domaine (`tests/domain/`, `tests/ui/`,
  `tests/design/`, `tests/platform/`, `tests/api/`).
- `npm run quality` — cliquets de taille de fichiers, cycles, code mort
  (baselines `scripts/quality/baselines/*.json`).
