# Feuille de route — Mon cahier de textes

> **Statut :** document vivant, révisé le 9 décembre 2026. Il remplace l'ancien « plan de migration Rust ».
> **Cap :** un **backend en Rust** qui porte les mécanismes et les règles, et une **interface web de qualité native** sur téléphone et tablette, construite avec les technologies web les plus récentes.
> **Méthode :** des phases courtes. Chacune a un objectif, des livrables cochables, des critères de sortie mesurables et un plan de repli.

---

## Sommaire

1. [Tableau de bord](#tableau-de-bord)
2. [État des lieux](#état-des-lieux)
3. [Principes directeurs](#principes-directeurs)
4. [Architecture cible](#architecture-cible)
5. [Phase 0 — Socle propre](#phase-0--socle-propre) ✅
6. [Phase 1 — Hygiène technique du front](#phase-1--hygiène-technique-du-front)
7. [Phase 2 — Système de design natif](#phase-2--système-de-design-natif)
8. [Phase 3 — Écrans signatures](#phase-3--écrans-signatures)
9. [Phase 4 — Fondations du backend Rust](#phase-4--fondations-du-backend-rust)
10. [Phase 5 — Les mécanismes passent en Rust](#phase-5--les-mécanismes-passent-en-rust)
11. [Phase 6 — Consolidation et mesure](#phase-6--consolidation-et-mesure)
12. [Calendrier indicatif](#calendrier-indicatif)
13. [Risques](#risques)
14. [Journal des décisions](#journal-des-décisions)
15. [Hors périmètre](#hors-périmètre)
16. [Glossaire](#glossaire)

---

## Tableau de bord

| Phase | Thème | Durée estimée | Dépend de | État |
| --- | --- | --- | --- | --- |
| 0 | Socle propre : dépôt réorganisé, documentation unifiée | 1 sem. | — | ✅ Livrée |
| 1 | Hygiène du front : dépendances, compilateur, outillage, mesures | 2–3 sem. | 0 | ⏳ À lancer |
| 2 | Système de design natif : mise en page adaptative, mouvement, tactile | 4–6 sem. | 1 (en partie) | 🟡 Vague 1 en cours |
| 3 | Écrans signatures : chaque écran fini, sur chaque format | 6–8 sem. | 2 | ⏳ |
| 4 | Fondations Rust : espace Cargo, CI, hébergement, contrats | 2–3 sem. | 0 | 🟡 En cours (socle Cargo + CI + `/api/health` & `/api/calendar`) |
| 5 | Les mécanismes passent en Rust, route par route | 10–12 sem. | 4 | ⏳ |
| 6 | Consolidation : retrait de Node, observabilité, rétrospective | 2 sem. | 5 | ⏳ |

Les deux chantiers avancent en parallèle :

```
Front  ─ 0 ─► 1 ─► 2 ─────► 3 ──────────────►
Back        └──► 4 ─► 5 ───────────► 6 ─────►
```

L'interface ne dépend jamais d'une phase backend : les contrats d'API restent identiques.

---

## État des lieux

Mesuré le 9 décembre 2026, après la réorganisation de la phase 0.

| Couche | Fichiers | Lignes | Contenu | Destination |
| --- | ---: | ---: | --- | --- |
| `api/` (7 routes et `_lib`, `_admin`) | 30 | ~4 000 | sync, auth, admin, messages, notify, calendar, official-events ; Firestore, Upstash, Web Push, FCM résiduel | **Rust** (phases 4–5) |
| `scripts/server/` | 2 | ~740 | Serveur de développement et API simulées | Remplacé par `cargo run` et l'émulateur |
| `src/domain/` | 139 | ~16 100 | Règles pures, isolées de React (`check:architecture`) | **Règles d'autorité → Rust** ; projection d'affichage → reste en TS |
| `src/infrastructure/` | 38 | ~3 500 | Stockage local, transport de sync, push, impression | Reste en TS (client) |
| `src/features/`, `src/components/`, `src/admin/` | 333 | ~46 700 | Écrans React, Radix, Motion, KaTeX, RTL | **Front moderne** (phases 1–3) |
| `src/styles/`, `src/i18n/`, `src/constants/` | ~190 | ~9 300 + données | Jetons, thèmes, traductions | Front |
| `tests/` (domain, ui, design, platform, cloud) | 195 | ~23 900 | 1 038 tests tsx et 338 tests UI esbuild | Les contrats deviennent la spécification du backend |

**Pile actuelle**
- **Client :**
  - React 19.1, Vite 6.2, TypeScript 5.8, Tailwind 4.3 ;
  - `framer-motion` 12, et `motion` 12 installé en double ;
  - Radix, `react-modal-sheet`, `@tanstack/react-table`, zod 4, immer, KaTeX ;
  - polices Geist et Alexandria ;
  - PWA seule : Capacitor a été retiré.
- **Serveur :**
  - fonctions Vercel en Node, région `cdg1` ;
  - Firestore, Upstash Redis, Firebase Auth ;
  - Web Push VAPID.
- **Reliquat FCM et push natif :** encore branché. Les fichiers concernés sont `api/notify.ts`, `api/messages.ts`, `api/_admin/teachers.ts` et `src/infrastructure/push/nativePushCleanup.ts`.

**Ce qui manque encore**
- Côté outillage et rendu : React Compiler, View Transitions, Web Worker, Popover API et positionnement par ancre. `content-visibility` n'est utilisé qu'à un seul endroit.
- Côté mise en page : classes de fenêtre unifiées (il existe trois seuils dispersés : 768, 1023 et 1199 px) et rail de navigation pour tablette.

---

## Principes directeurs

1. **Rust uniquement côté serveur.** Le backend est la source de vérité des mécanismes : synchronisation, fusion, validation, calendrier, évaluations, notifications, administration. Il n'y a pas de Rust ni de WASM dans le navigateur.
2. **Le front affiche, anticipe et reste hors ligne.**
   - Le client garde un cache local et applique les actions de façon optimiste.
   - Le serveur tranche ensuite.
   - Les calculs nécessaires à l'affichage hors ligne restent en TypeScript, et des tests de parité les vérifient contre le Rust.
3. **Qualité native, pas imitation.**
   - L'interface reprend les principes qui font la qualité d'une application Android native : mise en page adaptative, mouvement physique, retours tactiles, affichage bord à bord, typographie soignée.
   - Elle les applique avec les standards du web, sans copier la marque, les composants ou les assets de qui que ce soit.
4. **Motif *strangler* :**
   - une route à la fois ;
   - mêmes URL, mêmes contrats JSON, mêmes codes d'erreur ;
   - bascule progressive, retour arrière en une ligne de `vercel.json`.
5. **Les tests d'abord.** Les suites existantes deviennent des tests de contrat, rejoués sur les deux implémentations avant chaque bascule.
6. **Mesurer, puis décider.** Chaque phase fixe des seuils. Si une route Rust ne fait pas mieux, elle ne bascule pas.
7. **La charte AGENTS.md fait foi**, de la règle 60-30-10 aux états vides valorisés en passant par les animations de 150 à 300 ms.

---

## Architecture cible

```
┌──────────────────────────── Navigateur (PWA) ────────────────────────────┐
│ React 19 + React Compiler · Vite (Rolldown) · Tailwind 4 · motion        │
│ Coquille adaptative (barre / rail / volets) · View Transitions · Popover │
│ Cache local + actions optimistes · Web Worker (parsing, recherche)       │
│ Types et schémas zod générés depuis Rust                                 │
└───────────────────────────────┬──────────────────────────────────────────┘
                                │  /api/*  (contrats JSON inchangés)
┌───────────────────────────────▼──────────────────────────────────────────┐
│ crates/                                                                  │
│   cahier-core   règles pures : fusions, validation, calendrier,          │
│                 évaluations, devoirs, décisions de l'assistant           │
│   cahier-api    Axum + Tower : routes, auth Firebase, limites, traces    │
│   cahier-store  Firestore (gRPC) et Upstash Redis, derrière des traits   │
│   cahier-push   Web Push VAPID (et FCM tant que nécessaire)              │
└──────────────────────────────────────────────────────────────────────────┘
          Firestore · Upstash Redis · Firebase Auth (inchangés)
```

---

## Phase 0 — Socle propre

**Objectif :** un dépôt qu'on comprend en trente secondes.

**Livrables**
- [x] Point de récupération `avant-restructuration` (AGENTS §13).
- [x] Racine minimale : les PDF de test, `Creat_apk.ps1` et `components.json` sont supprimés. `server/` et `quality/` passent sous `scripts/`.
- [x] `src/` passe de 17 à 14 dossiers : `state/` réunit les contextes et le store, `lib/config/` reçoit la configuration, `types/index.ts` remplace `types.ts`.
- [x] `scripts/` en sept dossiers, dont `previews/` qui réunit tous les bancs d'aperçu et de capture.
- [x] `tests/` en cinq domaines (`domain`, `ui`, `design`, `platform`, `cloud`), avec des lanceurs récursifs.
- [x] `docs/` en cinq dossiers. 121 liens morts sont réparés, et cette feuille de route remplace l'ancien plan.

**Critères de sortie (atteints)**
- Le nombre de tests est inchangé : 1 038 et 338.
- `tsc`, `check:architecture`, `knip`, `quality` et `check:i18n` sont verts.

---

## Phase 1 — Hygiène technique du front

**Objectif :** un moteur plus léger et plus rapide avant de polir l'interface.
**Pourquoi maintenant :** chaque gain ici profite à toutes les phases de design. Le React Compiler, en particulier, supprime la mémoïsation écrite à la main.

**Livrables**
- [ ] **Une seule bibliothèque de mouvement :** migrer les 13 imports `framer-motion` vers `motion/react`, retirer `framer-motion` et charger les fonctions à la demande avec `LazyMotion`.
- [ ] **React 19.2 ou version stable ultérieure** : `useEffectEvent`, et `<Activity>` pour garder les écrans en mémoire sans les rendre.
- [ ] **React Compiler 1.x**, activé dossier par dossier en commençant par `components/ui`. Retirer ensuite les `memo` et `useMemo` devenus inutiles.
- [ ] **Vite** sur la version stable avec Rolldown, et plugin React à jour. Les plugins de `scripts/vite/` sont revalidés.
- [ ] **Décision FCM et push natif :** purger ce code si aucun appareil natif ne reste en service, sinon documenter pourquoi on le garde.
- [ ] **Web Vitals de terrain** déjà collectés (`webVitals.ts`) : publier un tableau de référence par format d'appareil.
- [ ] **Budgets** : `check:bundle` est resserré une fois `framer-motion` retiré.

**Critères de sortie**
- Bundle initial réduit d'au moins 8 %.
- Aucun `memo` manuel restant dans `components/ui`.
- Les tests et l'ensemble des contrôles sont verts.

**Métriques :**
- taille du bundle initial (gzip) ;
- durée du build ;
- INP médian (p50) et INP p75 sur l'éditeur.

**Risques et repli :** si le compilateur casse un composant, on désactive le compilateur pour ce fichier avec la directive `"use no memo"`, en attendant la correction.

---

## Phase 2 — Système de design natif

**Objectif :** sur téléphone et tablette, une interface qui se ressent comme une application native, au point d'être une vraie pièce d'art. Fluide, tactile et cohérente.
**Pourquoi maintenant :** c'est ce que l'enseignant perçoit chaque jour (niveaux viscéral et comportemental, AGENTS §10).

### 2.1 Mise en page adaptative par classes de fenêtre
| Classe | Largeur | Navigation | Disposition |
| --- | --- | --- | --- |
| Compacte | < 600 px | Barre d'onglets en bas, dans la zone du pouce | Un volet |
| Moyenne | 600–1023 px | **Rail de navigation** de 80 px (icône et libellé, pastille animée) | Un volet aéré, ou deux volets en paysage |
| Étendue | ≥ 1024 px | Barre latérale | Deux volets liste/détail : classes et cahier, messages et conversation |

Les seuils sont déclarés une seule fois sous forme de jetons, puis utilisés partout par les media queries et les *container queries*.

### 2.2 Mouvement
- **Transitions d'écran** avec la View Transitions API (`document.startViewTransition`, puis `<ViewTransition>` de React dès qu'il est stable) :
  - élément partagé entre la carte de classe et l'en-tête du cahier ;
  - retour arrière animé dans le sens inverse.
- **Ressorts** `motion` (rigidité 500, amortissement 28), sur `transform` et `opacity` uniquement.
- **Durées** de 150 à 300 ms ; avec `prefers-reduced-motion`, l'affichage devient instantané.
- **En CSS natif :**
  - `@starting-style` pour les entrées ;
  - `interpolate-size` pour les hauteurs automatiques ;
  - `animation-timeline: scroll()` pour la barre d'application qui se replie.

### 2.3 Matière tactile
- **Calques d'état** unifiés : survol +10 %, pression −10 % avec une compression de 0,97, focus visible.
- **Onde de pression** sur les cibles principales.
- **Haptique** : `navigator.vibrate` est réservé aux actions qui comptent (validation, glisser-déposer) et peut être désactivé. Sur iOS, il n'y a pas de vibration : le retour reste visuel.
- **Feuilles en bas d'écran** déplaçables (`react-modal-sheet`), avec poignée, points d'arrêt et fermeture par geste.
- **Cibles** d'au moins 48 px sur tablette et 44 px sur téléphone.

### 2.4 Bord à bord et système
- Affichage bord à bord :
  - `viewport-fit=cover` et `env(safe-area-inset-*)` ;
  - `theme-color` dynamique qui suit le thème ;
  - unités `dvh` et `svh`, et `interactive-widget=resizes-content` pour le clavier virtuel.
- Manifeste PWA : `display_override`, icônes adaptatives (`maskable`, `monochrome`), raccourcis.

### 2.5 Couleur, forme, typographie
- **Couleurs :** palettes en OKLCH dérivées de la teinte de l'enseignant avec `color-mix()` et la syntaxe de couleur relative ; `light-dark()` pour les deux modes.
- **Élévation :** paliers tonaux plutôt que des ombres lourdes. Le mode sombre est étagé, il n'est pas inversé (AGENTS §9.5).
- **Formes :** échelle de rayons imbriqués (rayon intérieur = rayon extérieur − marge intérieure).
- **Typographie :** polices variables Geist et Alexandria, coupées en sous-ensembles ; `text-wrap: balance` sur les titres et `pretty` sur les paragraphes.

**Livrables**
- [x] Vague 1 (déc. 2026) :
  - rail de 80 px replié par défaut sous 1200 px, avec pastille et libellé ;
  - barre du bas à pastille de 64 × 32 ;
  - transitions d'écran à axe partagé ;
  - titre partagé entre la carte de classe et le cahier ;
  - calques d'état ;
  - boutons qui se compriment à la pression ;
  - barre de l'éditeur qui s'élève au défilement.

  Fichiers : `src/platform/viewTransition.ts`, `src/styles/view-transitions.css`, `tests/design/test-native-shell.ts`.
- [ ] Vague 2 : feuilles en bas d'écran pour les modales sur téléphone, deux volets liste/détail sur tablette en paysage.
- [ ] Vague 3 : palettes OKLCH et paliers d'élévation, icônes PWA adaptatives.
- [ ] Atelier de captures de référence : téléphone (390 px), tablette portrait (820 px) et tablette paysage (1180 px) ; clair et sombre ; FR et AR.

**Critères de sortie**
- 60 images/s en défilement et en glisser-déposer, sur un Android de milieu de gamme.
- INP < 200 ms, CLS = 0, contraste AA sur toutes les surfaces.
- Aucune régression sur les captures de référence.

**Risques et repli :** prise en charge inégale selon les navigateurs. Chaque nouveauté arrive avec un repli statique : sans View Transitions, l'écran change sans animation ; sans `animation-timeline`, la barre reste fixe.

---

## Phase 3 — Écrans signatures

**Objectif :** chaque écran est fini sur chaque format, et pas seulement « responsive ».

| Écran | Téléphone | Tablette |
| --- | --- | --- |
| Tableau de bord | Cartes de classe empilées, prochaine séance mise en avant | Grille bento, aperçu de la semaine à côté |
| Cahier (éditeur) | Rangées en pleine largeur, barre d'outils dans la zone du pouce | Plan du programme à gauche, rangées à droite |
| Évaluations | Feuilles en bas d'écran, saisie rapide | Tableau et fiche élève côte à côte |
| Messages | Liste, puis conversation | Liste et conversation dans deux volets |
| Paramètres | Pages successives | Navigation et contenu dans deux volets |
| Accueil et onboarding | Étapes plein écran, amorçage cognitif | Étapes centrées, aperçu du cahier |

**Livrables**
- [ ] Chorégraphie du mouvement écrit par écran (entrée, sortie, élément partagé).
- [ ] États vides valorisés et squelettes à chargement progressif (*shimmer*), sur tous les écrans.
- [ ] Web Worker pour le parsing des contenus JSON lourds et la recherche.
- [ ] `content-visibility: auto` sur les longues listes, Popover API et positionnement par ancre pour menus et infobulles.
- [ ] Navigation API (interception du retour, restauration du défilement) et Speculation Rules (préchargement des écrans probables), avec repli.

**Critères de sortie**
- Tous les écrans ont des captures de référence validées sur les trois formats.
- INP < 100 ms sur un cahier de 300 rangées.
- LCP < 1,8 s sur un Android de milieu de gamme.

---

## Phase 4 — Fondations du backend Rust

**Objectif :** un squelette Rust en production qui ne sert encore rien de critique.

**Livrables**
- [x] Espace de travail Cargo `crates/`, avec les crates `cahier-core`, `cahier-api`, `cahier-store` et `cahier-push`.
- [x] CI : `cargo fmt`, `clippy -D warnings`, `cargo test` (`.github/workflows/rust.yml`) ; reste `cargo deny` et image de conteneur.
- [ ] **Décision d'hébergement**, prise sur prototype (latence vers Firestore, démarrage à froid, coût) :
  - Cloud Run `europe-west9` (Paris) ;
  - ou runtime Rust sur Vercel.
- [ ] **Authentification :** jetons Firebase vérifiés avec `jsonwebtoken`, clés publiques Google en cache, rotation respectée.
- [ ] **Accès aux données :**
  - Firestore en gRPC, via le SDK officiel `google-cloud-rust` ou la crate `firestore` ;
  - Redis Upstash, avec une limitation de débit atomique.
- [ ] **Harnais de contrat :** les mêmes requêtes sont rejouées sur Node et sur Rust, et les réponses sont comparées champ par champ.
- [ ] **Types partagés :** schémas exportés par `schemars` puis générés en types TypeScript et zod pour le client.
- [x] Traces `tracing` en JSON, avec un identifiant de requête propagé (`x-request-id`).

**Critères de sortie :** une route factice (`/api/health`) servie par Rust en préproduction, avec un p95 inférieur ou égal à celui de Node.

---

## Phase 5 — Les mécanismes passent en Rust

**Objectif :** le serveur Rust devient la source de vérité des règles. Le client ne fait plus qu'afficher et anticiper.

| Étape | Route ou mécanisme | Contenu déplacé côté serveur | Durée |
| --- | --- | --- | --- |
| 5.1 | `calendar`, `official-events` | Calendrier officiel, vacances, événements, lecture seule | 1–2 sem. |
| 5.2 | `sync` (critique) | Fusion à trois branches, révisions, instantanés, réconciliation des listes d'élèves, historique d'impression ; bascule par pourcentage d'appareils | 3–4 sem. |
| 5.3 | Évaluations et devoirs | Numérotation, conflits, politique de contrôle continu, cycle des devoirs, validation | 2 sem. |
| 5.4 | `messages`, `notify` | Messagerie, badges, Web Push VAPID, rappels de séance | 2 sem. |
| 5.5 | `auth`, `admin`, `_admin/*` | Identités, audit, limitation de connexion, documents | 2 sem. |
| 5.6 | Décisions de l'assistant | `pedagogicalBrain` et `companionDecision` produisent des décisions typées ; les textes FR, AR et EN restent dans `src/i18n` | 1–2 sem. |

**Règles de chaque étape**
- Les tests de contrat passent sur 100 % des requêtes rejouées.
- Les fusions sont vérifiées par propriétés avec `proptest` : commutativité, idempotence, aucune donnée perdue.
- Le code TypeScript serveur remplacé est supprimé dans la même livraison.
- Côté client, seule la projection d'affichage hors ligne est conservée, sous un test de parité.

**Critères de sortie**
- Toutes les routes `/api/*` sont servies par Rust.
- p95 de `sync` inférieur ou égal à l'actuel.
- Coût d'hébergement inférieur ou égal à l'actuel.
- Aucune perte de données sur la synchronisation multi-appareils.

**Repli :** chaque route rebascule vers Node en une ligne de `vercel.json`, tant que la phase 6 n'est pas faite.

---

## Phase 6 — Consolidation et mesure

**Livrables**
- [ ] Retrait des fonctions Node et de `scripts/server/`, remplacés par `cargo run` et l'émulateur Firestore.
- [ ] Front allégé des règles déplacées : les tests de parité TS ↔ Rust restent en place pour la projection hors ligne.
- [ ] Observabilité : tableaux de latence par route, alertes d'erreurs, Web Vitals de terrain.
- [ ] Documentation d'exploitation mise à jour dans `docs/operations/`.
- [ ] Rétrospective : comparer les mesures de départ et d'arrivée, puis réviser cette feuille de route.

**Critère de sortie :** un seul langage serveur et une seule définition de chaque règle.

---

## Calendrier indicatif

| Trimestre | Front | Backend |
| --- | --- | --- |
| T1 2027 | Phase 1, phase 2 vagues 1–2 | Phase 4 |
| T2 2027 | Phase 2 vague 3, phase 3 (tableau de bord, cahier) | 5.1, 5.2 (`sync`) |
| T3 2027 | Phase 3 (évaluations, messages, paramètres) | 5.3, 5.4 |
| T4 2027 | Finitions, mesures de terrain | 5.5, 5.6, phase 6 |

---

## Risques

| Risque | Probabilité | Impact | Parade |
| --- | --- | --- | --- |
| Couverture Firestore du SDK Rust | Moyenne | Élevé | Prototype dès la phase 4 sur l'émulateur ; repli sur la crate `firestore` |
| Double maintenance pendant la bascule | Élevée | Moyen | Une route à la fois, harnais de contrat, suppression immédiate du code remplacé |
| Hors ligne dégradé si tout passe côté serveur | Moyenne | Élevé | Projection d'affichage gardée en TS, actions optimistes, tests de parité |
| Prise en charge inégale des API web récentes | Élevée | Faible | Amélioration progressive : chaque API a un repli statique testé |
| Régressions visuelles | Moyenne | Moyen | Captures de référence sur trois formats, en FR et AR, clair et sombre |
| Surcharge de mouvement | Faible | Moyen | 150 à 300 ms maximum, `prefers-reduced-motion` respecté, revue par la charte |
| Compétences Rust | Moyenne | Moyen | Code sans `unsafe`, étapes courtes, revues croisées |

---

## Journal des décisions

| Date | Décision | Raison |
| --- | --- | --- |
| 2026-12 | Rust **uniquement côté serveur** ; pas de WASM côté client | Les mécanismes ont une seule source de vérité ; le front reste léger et pleinement web |
| 2026-12 | Front en web moderne, sans framework UI Rust | Garder Radix (accessibilité), KaTeX, le RTL et les API PWA ; la fluidité dépend du fil principal et du GPU, pas du langage |
| 2026-12 | Qualité native par les principes, sans imitation | Aucune marque ni aucun asset tiers ; les standards du web suffisent |
| 2026-12 | Dépôt réorganisé (phase 0) | Moins de dossiers, des chemins prévisibles, des tests rangés par domaine |
| 2026-11 | PWA seule ; Capacitor retiré | Une seule cible, mises à jour instantanées |

---

## Hors périmètre

- Réécrire l'interface en Rust, ou exécuter du Rust ou du WASM dans le navigateur.
- Remplacer Firebase Auth ou Firestore : la migration porte sur le code, pas sur les données.
- Les traductions et les constantes de programmes : ce sont des données.
- Une application native Android ou iOS : la PWA reste la cible unique.

---

## Glossaire

| Terme | Sens |
| --- | --- |
| *Strangler* | Remplacer un système morceau par morceau, derrière les mêmes URL |
| Test de contrat | La même requête est jouée sur deux implémentations, qui doivent répondre la même chose |
| Classe de fenêtre | Catégorie de largeur (compacte, moyenne, étendue) qui pilote la mise en page |
| Rail de navigation | Colonne verticale d'icônes avec libellés, sur le côté, pour les tablettes |
| Calque d'état | Voile de couleur qui signale le survol, la pression ou le focus |
| INP / LCP / CLS | Réactivité, temps d'affichage du contenu principal, stabilité de la mise en page |
| Projection d'affichage | Calcul côté client qui sert uniquement à montrer, jamais à trancher |
