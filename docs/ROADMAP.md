# Feuille de route technique — Mon cahier de textes

> Document unique de pilotage technique (mis à jour en décembre 2026). Remplace l'ancien plan `rust-migration-plan.md`.
> L'application est livrée en **PWA seule** (Capacitor retiré), hors-ligne d'abord, bilingue français / arabe (RTL natif).

---

## 1. État des lieux chiffré

### Cartographie du dépôt (après restructuration)

| Couche | Emplacement | Fichiers | Lignes | Responsabilité |
| --- | --- | ---: | ---: | --- |
| API serverless | `api/` (`_lib`, `_admin`, 7 routes) | 30 | ~4 030 | `sync`, `auth`, `admin`, `messages`, `notify`, `calendar`, `official-events`, Firestore, Upstash Redis, FCM/push |
| Serveur local | `scripts/server/` | 2 | ~745 | Serveur Express 5 + Vite middleware et maquette d'API locale (`npm run dev`) |
| Noyau métier pur | `src/domain/` | 139 | ~16 210 | Logique pure, isolée de React (`check:architecture`) : calendrier, curriculum, cahier, évaluations, notifications |
| Infrastructure client | `src/infrastructure/` | 34 | ~2 700 | Stockage résilient, moteur de synchronisation, impression, notifications locales et push |
| Écrans & UI React | `src/features/`, `src/components/`, `src/admin/` | 333 | ~46 990 | Éditeur de cahier, tableau de bord, paramètres, évaluations, modales, console d'administration |
| État, hooks & plateforme | `src/state/`, `src/hooks/`, `src/lib/`, `src/platform/`, `src/app/`, `src/types/` | 68 | ~5 290 | Contextes React, store Zustand, configuration KaTeX, adaptateurs PWA/navigateur |
| Données, i18n & styles | `src/i18n/`, `src/constants/`, `src/styles/` | 94 | ~5 700 | Traductions FR/AR/EN, catalogues pédagogiques, thèmes et collection typographique |

### Pile technique active

- **Client :** React 19.1, TypeScript 5.8, Vite 6.2, Tailwind CSS 4.3, Radix UI, `motion` 12 + `framer-motion` 12 (doublon à purger en Phase 1), Zustand 5, Immer 10, KaTeX 0.18, `@tanstack/react-table` 9, Zod 4.
- **Typographie embarquée (hors ligne, zéro CDN) :** Collection typographique moderne multi-styles (`Inter`, `Fira Sans`, `Plus Jakarta Sans`, `DM Sans`, `Outfit`, `Manrope`, `Geist`, `Source Sans 3`, `Source Serif 4`, `JetBrains Mono`) couplée aux contreparties arabes (`Alexandria`, `IBM Plex Sans Arabic`, `Cairo`, `Readex Pro`) et polices scientifiques locales (`Latin Modern Sans`).
- **Backend & données :** Vercel Functions (Node 20+, région `cdg1`), Firebase Auth, Cloud Firestore, Upstash Redis, Web Push (VAPID) + reliquats FCM/push natif encore branchés.
- **Qualité & CI :** `tsc --noEmit`, `check:architecture`, `knip`, `check:i18n`, `check:headers`, `check:secrets`, `check:bundle`, `scripts/quality/` (baselines gelées dans `scripts/quality/baselines/`).

---

## 2. Principes directeurs

1. **Approche *strangler* :** chaque brique (route API, calcul pur, optimisation front) est migrée isolément derrière des contrats inchangés. Zéro « grand soir ».
2. **Pas de réécriture de l'interface en Rust :** React + Radix + KaTeX + CSS moderne restent le meilleur socle pour l'accessibilité WCAG AA, le RTL arabe et la réactivité PWA. La fluidité vient d'un fil principal libre et d'animations GPU.
3. **Les tests en premier :** toute extraction vers Rust/WASM ou tout changement d'API passe par un test de parité (entrées identiques → sorties strictement identiques) avant retrait du code remplacé.
4. **Budget et mesure avant intuition :** aucune dépendance ni module WASM n'est conservé sans gain mesuré (poids gzippé, INP, LCP, p95).

---

## 3. Tableau de bord des phases

| Phase | Intitulé | Horizon indicatif | Statut | Dépendance |
| --- | --- | --- | --- | --- |
| **Phase 1** | Socle propre & hygiène du dépôt | T1 (en cours) | **En cours** (restructuration livrée) | — |
| **Phase 2** | Front moderne & fluidité 60 fps | T1 – T2 | Planifiée | Phase 1 |
| **Phase 3** | Cœur métier partagé Rust / WASM (`cahier-core`) | T2 – T3 | Planifiée | Phase 1 (et Worker de Phase 2) |
| **Phase 4** | Backend Rust (Axum + Tokio) | T3 – T4 | Planifiée | Phase 3 (`cahier-core`) |
| **Phase 5** | Consolidation, observabilité & retrait TS remplacé | T4 | Planifiée | Phases 2, 3, 4 |

---

## Phase 1 : Socle propre

### Objectif
Assainir durablement l'arborescence, supprimer les doublons de dépendances, trancher le sort des reliquats FCM/push natif et verrouiller un budget de bundle traçable.

### Pourquoi maintenant
Chaque phase suivante (React Compiler, Worker WASM, migration Axum) s'appuie sur des frontières nettes entre `src/domain/`, `src/state/`, `scripts/` et `api/`. Réduire le bruit structurel aujourd'hui divise le coût des revues et des codemods demain.

### Livrables
- [x] Nettoyer la racine du dépôt (suppression des PDF de test, `Creat_apk.ps1`, `components.json` ; déplacement de `server/` → `scripts/server/`, `quality/*.json` → `scripts/quality/baselines/`, `auto_commitv2.ps1` → `scripts/auto_commitv2.ps1`).
- [x] Simplifier `src/` : `src/types/index.ts`, fusion `stores/` + `contexts/` → `src/state/`, déplacement `config/` → `src/lib/config/`.
- [x] Regrouper `scripts/` en 7 dossiers (`assets/`, `firebase/`, `previews/`, `quality/`, `server/`, `validation/`, `vite/`) et `docs/` en 5 dossiers (`architecture/`, `archive/`, `guides/`, `operations/`, `specs/`).
- [x] Brancher la collection typographique moderne et les aperçus clair/sombre des 6 thèmes dans `Paramètres › Apparence`.
- [ ] Supprimer le doublon `framer-motion` / `motion` : migrer les **13 imports** restants de `framer-motion` vers `motion/react` et retirer `framer-motion` de `package.json`.
- [ ] Statuer formellement sur les reliquats FCM et push natif encore branchés dans :
  - `api/notify.ts`
  - `api/messages.ts`
  - `api/_admin/teachers.ts`
  - `src/infrastructure/push/nativePushCleanup.ts`
  - Produire une ADR explicite : **Option A** (purge complète, Web Push VAPID seul) ou **Option B** (conservation documentée si retour d'une enveloppe native envisagé).
- [ ] Consigner le budget de bundle de référence par chunk (`dist/assets`) dans `scripts/quality/baselines/`.

### Critères de sortie mesurables
- `npx tsc --noEmit`, `npm run check:architecture`, `npm run check:i18n`, `npm run build` et `npm run check:bundle` passent à 100 %.
- `grep -rn "framer-motion" src/` retourne `0`.
- ADR FCM/push natif signée et appliquée (zéro code mort non documenté).
- Zéro référence vers les anciens chemins hors `docs/archive/`.

### Métriques
- Dossiers racine : ≤ 8 dossiers suivis (`.github`, `api`, `assets`, `docs`, `public`, `scripts`, `src`, `tests`).
- Plafond chunk non compressé : **≤ 320 kB** (`scripts/vite/optimization.ts`).
- Chunk initial gzippé : **≤ 120 kB** hors polices et KaTeX différé.

### Risques et repli
- **Risque :** régression d'animation lors du passage des 13 imports `framer-motion` → `motion/react`.
  - **Repli :** vérifier `AnimatePresence`, `layoutId` et `useReducedMotion` sur les captures de `scripts/previews/` avant suppression du paquet.
- **Risque :** casse d'un appareil Android historique encore abonné via FCM si purge trop rapide.
  - **Repli :** maintenir un endpoint no-op de nettoyage (`nativePushCleanup.ts`) pendant un cycle de 60 jours avant suppression finale.

### Dépendances
- Aucune dépendance externe. Débloque directement les Phases 2 et 3.

---

## Phase 2 : Front moderne

### Objectif
Rendre la saisie quotidienne, le défilement des longs cahiers (300+ rangées) et les transitions d'écrans imperceptiblement fluides, y compris sur smartphones Android milieu de gamme.

### Pourquoi maintenant
Le client tourne déjà sur React 19.1 et Tailwind CSS 4.3, mais sans React Compiler, sans Web Worker pour les calculs lourds et sans View Transitions. Ce sont les gains de fluidité les plus élevés par heure investie, avant même d'introduire Rust.

### Livrables
- [ ] Migrer de Vite 6 vers **Vite 7** (puis préparer l'adoption de **Rolldown** dès sa stabilisation dans Vite).
- [ ] Activer **React Compiler** (`babel-plugin-react-compiler`) dossier par dossier (`src/components/`, `src/features/dashboard/`, puis `src/features/editor/`), et retirer les `React.memo` / comparateurs manuels devenus redondants.
- [ ] Adopter l'API **View Transitions** (`document.startViewTransition` / `<ViewTransition>`) pour les transitions Tableau de bord ↔ Cahier et les changements de classe, avec repli silencieux si non supporté ou si `prefers-reduced-motion` est actif.
- [ ] Déployer le CSS moderne sur les vues denses : `content-visibility: auto` + `contain-intrinsic-size` sur les rangées du cahier, *container queries* sur les cartes de classe, `@starting-style` sur les panneaux.
- [ ] Migrer les infobulles et menus contextuels légers vers **Popover API + CSS Anchor Positioning** (avec repli Radix là où la compatibilité navigateur l'exige).
- [ ] Déplacer les tâches CPU lourdes hors du fil principal via un **Web Worker dédié** : parsing/validation JSON des bulletins officiels, simulation d'impression et diagnostics pédagogiques.

### Critères de sortie mesurables
- **INP < 200 ms** (cible interne : < 100 ms sur un cahier de 300 rangées).
- **LCP < 2,5 s** (cible interne : < 1,8 s sur profil mobile simulé 4G / CPU ×4).
- **CLS = 0** à l'ouverture, au changement de thème/police et pendant l'édition.
- Zéro régression fonctionnelle sur les suites `test:editor`, `test:modals`, `test:pwa` et les captures FR/AR clair/sombre.

### Métriques
- Temps de build production (`npm run build`) réduit de ≥ 25 % après passage Vite 7 / Rolldown.
- Nombre de *long tasks* (> 50 ms) sur le fil principal lors d'une frappe rapide dans l'éditeur : **0**.

### Risques et repli
- **Risque :** incompatibilité d'un composant tiers (Radix, `react-modal-sheet`) avec React Compiler.
  - **Repli :** opt-out ciblé (`"use no memo"`) par composant le temps de la mise à jour amont.
- **Risque :** support partiel de CSS Anchor Positioning sur Safari / anciens WebViews.
  - **Repli :** détection `@supports (anchor-name: --a)` et conservation de Radix Popover en repli.

### Dépendances
- Phase 1 terminée (en particulier la purge `framer-motion` et l'hygiène `src/state/`).

---

## Phase 3 : Cœur métier Rust / WASM

### Objectif
Extraire les calculs purs et déterministes de `src/domain/` et `src/infrastructure/printing/` dans un crate unique `crates/cahier-core`, compilé en **WASM (`wasm-bindgen`)** pour le client et prêt en natif pour le backend Rust (Phase 4).

### Pourquoi maintenant
`src/domain/` (139 fichiers, ~16 210 lignes) est déjà strictement isolé de React grâce à `check:architecture`. Extraire ce noyau avant le backend garantit que le navigateur et le serveur exécuteront exactement les mêmes algorithmes de fusion, de calendrier et d'évaluations.

### Livrables
- [ ] Initialiser le workspace Cargo (`Cargo.toml`, `crates/cahier-core`) et le job CI dédié (`cargo test`, `cargo clippy -- -D warnings`, `cargo fmt --check`, `cargo deny`).
- [ ] Porter par tranches les modules purs prioritaires dans `cahier-core` :
  1. **Fusions & synchronisation :** `mergePrintHistory`, `mergeSyncableSettings`, `reconcileClassRosters`, signatures de séance.
  2. **Calendrier & horaires :** validation des dates, vacances, jours fériés, absences, créneaux dérivés.
  3. **Curriculum & évaluations :** calcul de progression, règles de contrôles continus, alertes pédagogiques.
  4. **Moteur de pagination d'impression :** `simulateFlow`, `justifyFlow`, `chooseSessionSplits` (la mesure DOM reste en TS ; Rust ne reçoit que les hauteurs).
- [ ] Compiler `cahier-core` en WASM (`wasm-pack` / `wasm-bindgen` + `wasm-opt -Oz`, `lto = true`, `panic = "abort"`) et le charger **à la demande dans le Web Worker** de la Phase 2.
- [ ] Mettre en place une **suite de tests de parité TS ↔ Rust/WASM** rejouant les mêmes jeux de données sur les deux moteurs, complétée par des tests par propriétés (`proptest` : commutativité, idempotence, absence de perte).

### Critères de sortie mesurables
- **100 % de parité** sur l'ensemble des cas de tests métier entre TS et Rust/WASM (0 écart toléré).
- Taille du module WASM compressé : **≤ 90 kB gzippé** par fragment chargé à la demande.
- Temps de calcul de pagination (grille complète) réduit d'au moins **3×** par rapport à l'implémentation JS.

### Métriques
- Couverture de tests Rust (`cargo llvm-cov`) sur `cahier-core` : **≥ 90 %**.
- Temps d'initialisation du module WASM dans le Worker : **< 30 ms**.

### Risques et repli
- **Risque :** surcoût de sérialisation JS ↔ WASM sur de gros objets cahier.
  - **Repli :** transferts groupés binaires ou `serde-wasm-bindgen` avec handles persistants côté Worker ; garder en TS les petites fonctions appelées à haute fréquence si le benchmark est neutre.
- **Risque :** dérive entre TS et Rust pendant la période de transition.
  - **Repli :** tests de parité bloquants en CI à chaque PR ; dès qu'une tranche atteint 100 % de parité et passe en production, l'implémentation TS est retirée (Phase 5).

### Dépendances
- Phase 1 (socle propre) et Web Worker de la Phase 2.

---

## Phase 4 : Backend Rust

### Objectif
Remplacer progressivement les fonctions serverless Node (`api/`, ~4 030 lignes) par un service **Rust (Axum + Tokio + Tower)** partageant `cahier-core`, tout en conservant **Cloud Firestore** et **Upstash Redis** sans migration de données.

### Pourquoi maintenant
Une fois `cahier-core` validé en Phase 3, le backend bénéficie immédiatement de la même logique de fusion et de validation stricte (`serde` + `garde`), avec des démarrages à froid quasi nuls et une empreinte mémoire divisée sur les routes les plus sollicitées (`sync`, `notify`).

### Livrables
- [ ] Créer `crates/cahier-api` (Axum + Tower : routage, vérification JWT Firebase, limitation de débit, journaux structurés `tracing`) et `crates/cahier-store` (traits testables pour Firestore gRPC et Upstash Redis).
- [ ] Conserver les mêmes URL `/api/*` via réécriture `vercel.json` (déploiement Cloud Run `europe-west9` ou runtime Rust Vercel — décision actée au prototype de la première route).
- [ ] Migrer les routes **une par une** (*strangler*), de la moins risquée à la plus critique :
  1. `GET /api/calendar` (lecture seule, validation hébergement + latence + auth)
  2. `GET /api/official-events` (lecture seule + cache)
  3. `POST /api/sync` (route critique : rejeu comparatif *shadow* des contrats TS vs Rust, puis bascule progressive par tranche d'utilisateurs)
  4. `/api/messages` et `/api/notify` (Web Push VAPID + décision FCM issue de Phase 1)
  5. `/api/auth` et `/api/admin` (audit, limitation de tentatives de connexion)
- [ ] Remplacer `scripts/server/mockApi.ts` par un profil local Rust connecté à l'émulateur Firestore.

### Critères de sortie mesurables
- **100 % de conformité de contrat JSON** (statuts HTTP, schémas, codes d'erreur) entre anciennes routes Node et nouvelles routes Rust sur toute la suite `tests/api/`.
- Latence **p95 de `/api/sync` ≤ p95 actuel** (cible : < 120 ms hors latence Firestore) et taux d'erreur 5xx < 0,05 %.
- Coût d'infrastructure mensuel inférieur ou égal à l'hébergement Vercel Node existant.

### Métriques
- Démarrage à froid (*cold start*) : **< 50 ms** (vs ~400–800 ms en Node serverless).
- Empreinte mémoire par instance en charge : **< 64 Mo**.

### Risques et repli
- **Risque :** maturité ou ergonomie du client Firestore Rust.
  - **Repli :** valider sur l'émulateur dès `/api/calendar` (`google-cloud-rust` ou crate `firestore` gRPC) ; en cas d'incompatibilité sur une route, la réécriture `vercel.json` rebascule instantanément sur la fonction Node correspondante.
- **Risque :** double maintenance Node + Rust pendant la migration.
  - **Repli :** ne jamais ouvrir plus de deux routes en migration simultanée ; supprimer la fonction Node dès 14 jours sans incident sur la route Rust.

### Dépendances
- Phase 3 (`cahier-core` livré pour les fusions et validations).

---

## Phase 5 : Consolidation

### Objectif
Refermer la période de transition : supprimer tout code TypeScript remplacé, industrialiser l'observabilité bout en bout, mettre à jour la documentation d'exploitation et tirer les enseignements chiffrés.

### Pourquoi maintenant
Une migration inachevée laisse deux systèmes en vie et double le coût de maintenance. Cette phase garantit un dépôt unique, simple et durable.

### Livrables
- [ ] Retirer les implémentations TS remplacées dans `src/domain/` et les fonctions Node remplacées dans `api/` + `scripts/server/mockApi.ts`.
- [ ] Mettre à jour les baselines qualité (`npm run quality:update`) et vérifier `knip` à zéro code mort.
- [ ] Mettre en place l'observabilité légère et respectueuse de la vie privée : traces structurées `tracing` côté API, métriques Web Vitals agrégées (INP/LCP/CLS) sans analytics tiers, alertes p95 et taux d'erreur.
- [ ] Actualiser `docs/architecture/` et `docs/operations/` (procédures d'astreinte, rollback `vercel.json`, sauvegarde Firestore, mise à jour du crate WASM).
- [ ] Rédiger la rétrospective finale (avant/après : temps de build, taille des bundles, INP/LCP, latence API, incidents).

### Critères de sortie mesurables
- Zéro implémentation dupliquée entre TS et Rust.
- Chaîne CI unifiée (`npm run check` + `cargo test` + `cargo clippy`) verte en moins de 5 minutes.
- Runbooks d'exploitation testés par au moins une répétition de restauration (`firebase:backup:rehearse`) et un rollback simulé.

### Métriques
- Réduction nette de la dette de fichiers > 400 lignes : **≥ 30 %**.
- Temps moyen de rétablissement (*MTTR*) sur rollback API : **< 5 minutes**.

### Risques et repli
- **Risque :** suppression prématurée d'un utilitaire TS encore utilisé par un script d'aperçu ou un test.
  - **Repli :** vérifier systématiquement `knip`, `tsc --noEmit`, `npm test` et `scripts/previews/` avant suppression.

### Dépendances
- Phases 2, 3 et 4 validées en production.

---

## Annexes

### A. Calendrier indicatif par trimestre

| Trimestre | Phase dominante | Jalons clés |
| --- | --- | --- |
| **T1** | Phase 1 → début Phase 2 | Restructuration livrée, purge `framer-motion`, ADR FCM/push, Vite 7 + React Compiler |
| **T2** | Phase 2 → début Phase 3 | View Transitions, `content-visibility`, Web Worker, création `cahier-core` (fusions + calendrier) |
| **T3** | Phase 3 → début Phase 4 | Pagination & évaluations WASM, parité 100 %, Axum sur `calendar`, `official-events`, début `sync` |
| **T4** | Phase 4 → Phase 5 | Bascule complète `sync`/`messages`/`notify`/`auth`/`admin`, retrait du code remplacé, observabilité & rétrospective |

### B. Matrice des risques transversaux

| Risque | Probabilité | Impact | Parade principale |
| --- | --- | --- | --- |
| Régression visuelle FR / AR (RTL, thèmes, polices) | Moyenne | Élevé | Comparaison systématique des captures `scripts/previews/` en clair et sombre |
| Divergence de logique entre TS et Rust pendant la bascule | Moyenne | Critique | Tests de parité automatisés en CI + `proptest` + rejeu *shadow* sur `sync` |
| Inflation du poids client (polices + WASM) | Faible | Élevé | Chargement WASM paresseux dans un Worker (`≤ 90 kB` gzip) + garde-fou `check:bundle` |
| Complexité d'exploitation multi-langages (Node + Rust) | Moyenne | Moyen | Workspace Cargo minimal, zéro `unsafe`, CI unique, bascule réversible via `vercel.json` |
| Dépendance aux services Google / Upstash | Faible | Élevé | Traits d'abstraction dans `cahier-store`, tests sur émulateur, répétitions de sauvegarde |

### C. Glossaire

- **ADR (*Architecture Decision Record*) :** courte note datée documentant un choix structurant (contexte, options, décision, conséquences).
- **CLS / INP / LCP :** Core Web Vitals mesurant respectivement la stabilité visuelle (*Cumulative Layout Shift*), la réactivité aux interactions (*Interaction to Next Paint*) et le temps d'affichage principal (*Largest Contentful Paint*).
- **Motif *strangler* :** stratégie de migration consistant à remplacer progressivement un système existant brique par brique derrière son interface d'origine.
- **PWA (*Progressive Web App*) :** application web installable fonctionnant hors ligne via service worker (`public/sw.js`) et manifestes (`manifest*.webmanifest`).
- **Test de parité :** test automatisé qui soumet les mêmes entrées à l'ancienne implémentation (TS) et à la nouvelle (Rust/WASM) et impose des sorties strictement égales.

### D. Hors périmètre (explicite et assumé)

- Réécriture de l'interface utilisateur en Rust (Leptos, Dioxus, Yew).
- Migration hors de Firebase Auth, Cloud Firestore ou Upstash Redis (les schémas de données et comptes enseignants restent intacts).
- Retour d'une application hybride Capacitor / Cordova : le canal de distribution reste la **PWA**.
- Refonte des URL publiques dans `public/` (mises en cache par `public/sw.js`) ou des chemins `/api/*` attendus par les clients déjà installés.
- Traductions et catalogues de programmes officiels (`src/i18n/`, `public/contenus/`, `public/bulletins_json_*`) : ce sont des données, pas du code à migrer.
