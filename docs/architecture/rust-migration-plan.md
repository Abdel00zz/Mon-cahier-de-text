# Plan de migration : backend en Rust, front sur la pile web la plus fluide

> Statut : proposition révisée (décembre 2026). Aucune ligne de Rust n'est encore livrée.
> Trois pistes indépendantes, chacune avec ses critères d'arrêt :
> **A.** le backend passe en Rust ; **B.** la logique métier pure devient un noyau Rust partagé (serveur natif + WASM côté client) ;
> **C.** le front reste web et adopte les technologies les plus récentes pour la fluidité. L'interface n'est pas réécrite en Rust.

## 1. État des lieux mesuré

| Couche | Fichiers | Lignes | Contenu | Piste |
| --- | ---: | ---: | --- | --- |
| `api/` (7 points d'entrée) | 7 | ~1 000 | `sync`, `auth`, `admin`, `messages`, `notify`, `calendar`, `official-events` | **A** |
| `api/_lib`, `api/_admin` | 22 | ~2 900 | Firestore, Upstash Redis, FCM/push natif, jetons Firebase, validation, audit, limitation de débit | **A** |
| `server/` | 2 | ~740 | Serveur de développement et maquette d'API | A (remplacé) |
| `src/domain` | 131 | ~15 300 | Logique pure, déjà isolée de React (`check:architecture`) | **B** |
| `src/infrastructure` | 40 | ~3 500 | Pagination d'impression, signatures, transport de synchronisation | B (calculs) |
| `src/features`, `src/components`, `src/admin` | 311 | ~44 400 | Écrans React, Radix, Motion, KaTeX, RTL | **C** |
| `src/i18n`, `src/constants`, `src/styles` | 185 | ~11 800 | Données, traductions, CSS | C |

Hébergement actuel : fonctions Vercel (Node, région `cdg1`), Firestore, Upstash Redis, Firebase Auth, FCM. Client : React 19.1, Vite 6, Tailwind 4, Capacitor 7, `framer-motion` 12, `@tanstack/react-table` ; ni React Compiler, ni Web Worker, ni View Transitions.

## 2. Piste A — Backend en Rust

### Pourquoi

- Une seule définition des règles de fusion (`mergePrintHistory`, `mergeSyncableSettings`, `reconcileClassRosters`…), vérifiée par le compilateur, au lieu d'un TypeScript dupliqué entre `api/` et `server/dev`.
- Démarrage à froid de quelques millisecondes et empreinte mémoire bien plus faible que Node : `sync` et `notify` sont appelés à chaque ouverture d'appareil.
- Validation stricte par les types (`serde` + `garde`) : un champ inconnu ou mal typé est refusé avant toute écriture.

### Architecture cible

```
crates/
  cahier-core     logique pure : fusions, validation, dates, signatures (piste B)
  cahier-api      Axum + Tower : routes, authentification, limitation de débit, journaux
  cahier-store    accès Firestore (gRPC) et Redis, derrière des traits testables
  cahier-push     FCM HTTP v1 et push natif
```

| Besoin actuel (TypeScript) | Équivalent Rust |
| --- | --- |
| Fonctions Vercel Node | Axum sur Tokio, déployé sur Cloud Run `europe-west9` (Paris, même cloud que Firestore) ou sur le runtime Rust de Vercel si la région et les limites conviennent. Décision au prototype A1. |
| `firebase-admin` Firestore | Client gRPC Firestore : SDK officiel `google-cloud-rust` si sa couverture Firestore suffit au lancement, sinon la crate `firestore` |
| Vérification des jetons Firebase | `jsonwebtoken` + clés publiques Google en cache (rotation respectée) |
| `@upstash/redis` | `redis` (TLS) ou API REST Upstash via `reqwest` ; limitation de débit atomique par script Lua |
| FCM / push natif | `reqwest` + `gcp_auth` (OAuth du compte de service) |
| `zod` côté serveur | `serde` + `garde` ; schémas JSON exportés par `schemars` pour le client |
| Journaux et audit | `tracing` (JSON), identifiant de requête propagé |

### Étapes (motif *strangler*, une route à la fois)

| Étape | Contenu | Durée |
| --- | --- | --- |
| A0 | Espace de travail Cargo, CI (`cargo test`, `clippy -D warnings`, `fmt`, `cargo deny`), image de conteneur, préproduction | 1 sem. |
| A1 | `official-events` et `calendar` (lecture seule) : valider l'hébergement, la latence et l'authentification | 1–2 sem. |
| A2 | `sync`, la route critique : tests de contrat rejoués sur les **deux** implémentations (mêmes requêtes, mêmes réponses), puis bascule progressive par pourcentage d'appareils | 3 sem. |
| A3 | `auth`, `messages`, `notify` (push) | 2 sem. |
| A4 | `admin` et `_admin/*` (audit, limitation de connexion) | 2 sem. |
| A5 | Retrait des fonctions Node ; `server/dev` remplacé par `cargo run` + émulateur Firestore | 1 sem. |

Le client ne voit rien : mêmes URL (`/api/*` réécrites vers le service Rust), mêmes contrats JSON, mêmes codes d'erreur.

### Critères de passage

- Contrats identiques sur 100 % des requêtes rejouées (suites `tests/` existantes et captures anonymisées).
- p95 de `sync` inférieur ou égal à l'actuel ; fusions vérifiées par propriétés (`proptest` : commutativité, idempotence, aucun enregistrement perdu).
- Coût d'hébergement inférieur ou égal. Sinon, la route concernée reste sur Vercel Node.

## 3. Piste B — Noyau métier partagé (Rust natif + WASM)

`cahier-core` sert deux fois : compilé nativement dans `cahier-api`, et en WASM (`wasm-bindgen`) pour le client, chargé **à la demande** (plafond de 90 kB gzip par fragment, voir `infrastructure.md`).

1. **Fusions et validation** (dès A2) : le serveur et l'appareil appliquent exactement le même code.
2. **Impression** : `simulateFlow`, `justifyFlow`, `chooseSessionSplits`, la grille de recherche (891 simulations), `pageOffset`, les signatures de séance. La mesure DOM (`measureDomFlow`) reste en TypeScript : Rust ne reçoit que des hauteurs.
3. **Projection du cahier** : `lessonRows`, `contentNumbering`, `classSessionDates`, `createPrintSelection`, et les planificateurs de déplacement (`planContentDrop`, `planStructureDrop`). L'application sur le brouillon Immer reste en TypeScript.
4. **Diagnostic et assistant** : `pedagogicalBrain`, `companionDecision`. Rust produit des décisions typées, jamais des phrases ; les textes FR/AR/EN restent dans `src/i18n`.

Chaque fonction migrée passe un banc d'équivalence TS/WASM sur les jeux des tests existants. L'implémentation TypeScript est supprimée dans la même livraison.

## 4. Piste C — Front : la pile web la plus fluide

Réécrire l'interface en Rust (Leptos, Dioxus) ferait perdre Radix (accessibilité), KaTeX, la typographie bilingue RTL et les greffons Capacitor, sans gain perceptible. La fluidité dépend d'un **fil principal libre** et d'**animations composées par le GPU**, pas du langage. Les leviers retenus :

| Levier | Effet attendu | Où |
| --- | --- | --- |
| **React Compiler 1.x** | Mémoïsation automatique ; supprime les comparateurs écrits à la main (`ContentRenderer`, rangées du tableau) | Tout `src/`, activé dossier par dossier |
| **Vite 7 + Rolldown** | Builds et rechargements à chaud plus rapides, découpage plus fin | Outillage |
| **Web Worker + WASM** (piste B) | Pagination, diagnostics et fusions hors du fil principal : la saisie n'est jamais bloquée | `infrastructure/printing`, `domain/intelligence` |
| **View Transitions API** (`<ViewTransition>` de React, `document.startViewTransition`) | Passage tableau de bord → cahier, ouverture des modales et changement de classe animés sans bibliothèque | Navigation, modales |
| **`motion` 12** (successeur de `framer-motion`) avec `LazyMotion` | Ressorts de 150 à 300 ms sur `transform` et `opacity` uniquement, bundle plus léger | Boutons, onglets, glisser-déposer |
| **CSS moderne** : `content-visibility: auto`, *container queries*, animations liées au défilement, `@starting-style`, couleurs OKLCH | Rangées hors écran non rendues, mise en page par composant, entrées d'éléments sans JavaScript | Tableau, cartes, en-têtes collants |
| **API Popover + positionnement par ancre** | Infobulles et menus natifs, sans calcul de position en JavaScript | Badges, menus contextuels |
| **Polices variables en sous-ensembles** (Lexend, IBM Plex Sans Arabic) | Moins d'octets, aucun saut de mise en page au chargement | `fonts.css` |
| **TypeScript à jour**, `zod` 4 côté client | Vérification plus rapide, schémas alignés sur `schemars` (piste A) | Outillage |
| **Capacitor 8** | WebView Android récente : WASM et View Transitions disponibles | Application mobile |

Objectifs mesurés (Web Vitals de terrain) : INP < 100 ms sur un tableau de 300 rangées, LCP < 1,8 s sur un Android milieu de gamme, CLS = 0, 60 images/s pendant le glisser-déposer.

## 5. Calendrier indicatif

| Trimestre | Piste A | Piste B | Piste C |
| --- | --- | --- | --- |
| T1 | A0–A1 | Fusions et validation dans `cahier-core` | React Compiler, Vite 7, polices |
| T2 | A2 (`sync`) | Impression en WASM dans un Worker | View Transitions, `content-visibility` |
| T3 | A3–A4 | Projection du cahier, planificateurs | Popover et ancres, Capacitor 8 |
| T4 | A5 (retrait de Node) | Diagnostic et assistant | Mesures INP/LCP, finitions |

## 6. Risques

| Risque | Parade |
| --- | --- |
| Couverture du SDK Firestore en Rust | Prototype A1 sur l'émulateur ; repli sur la crate `firestore` (gRPC) |
| Double maintenance pendant la bascule | Une route à la fois, tests de contrat sur les deux implémentations, retrait de Node à chaque étape |
| Poids du WASM côté client | Chargement différé par fonctionnalité, `wasm-opt -Oz`, `lto`, `panic = "abort"` |
| Coût de sérialisation à la frontière WASM | `serde-wasm-bindgen`, transferts groupés, handles persistants |
| Compétences Rust de l'équipe | Code pur sans `unsafe`, revues croisées, étapes courtes |
| Régressions visuelles côté front | Captures de l'atelier `scripts/guide-preview` comparées à chaque étape, en FR et AR, clair et sombre |

## 7. Hors périmètre, assumé

- Réécriture de l'interface en Rust.
- Remplacement de Firebase Auth ou de Firestore : la migration porte sur le code, pas sur les données.
- Traductions et constantes de programmes : ce sont des données.
