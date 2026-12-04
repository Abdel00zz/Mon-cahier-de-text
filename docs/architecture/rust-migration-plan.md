# Plan de migration du front vers Rust

> Statut : proposition (décembre 2026). Aucune ligne de Rust n'est encore livrée.
> Ce document fixe l'ordre des travaux, les critères d'arrêt et ce qui ne doit **pas** migrer.

## 1. État des lieux mesuré

| Couche | Fichiers | Lignes | Nature | Migrable en Rust ? |
| --- | ---: | ---: | --- | --- |
| `src/domain` | 131 | ~15 300 | Logique pure (cahier, calendrier, évaluations, synchronisation, assistant) — déjà isolée de React par `check:architecture` | **Oui, cible prioritaire** |
| `src/infrastructure` | 40 | ~3 500 | Impression (pagination, signatures), stockage, transport de synchronisation | Partiellement (calculs) |
| `api/` + `server/` | 31 | ~4 600 | Fonctions Vercel (Node), validation, fusions | Oui, via le même noyau |
| `src/features` + `src/components` + `src/admin` | 311 | ~44 400 | Écrans React, Radix, framer-motion, KaTeX, RTL | **Non** (voir §5) |
| `src/i18n`, `src/constants`, `src/styles` | 185 | ~11 800 | Données, traductions, CSS | Non (données, pas du code) |
| `src/platform`, `src/hooks`, `src/contexts` | 52 | ~5 000 | Ponts Capacitor, état React | Non |

Atouts déjà en place : domaine pur et testé (≈ 1 330 tests), schémas `zod` comme contrats, bancs d'essai (`bench:pilotage`, `bench:editor`, `bench:json`), budgets de bundle stricts.

## 2. Décision directrice : un noyau Rust, pas une réécriture de l'interface

Une réécriture complète de l'interface (Leptos, Dioxus, Yew) ferait perdre l'accessibilité Radix, le rendu KaTeX, la typographie bilingue RTL, les animations à ressort et les greffons Capacitor, pour un gain de performance que l'interface n'exige pas : la latence perçue vient des **calculs** (pagination A4, projection du cahier, fusions de synchronisation, diagnostics de l'assistant), pas du rendu React.

La migration suit donc le motif *strangler* :

```
React (inchangé) ──► façade TypeScript (même signature) ──► cahier-core (Rust → WASM)
API Vercel       ──► même façade                        ──► cahier-core (WASM dans Node)
```

Un seul code métier, exécuté à l'identique sur le téléphone, le navigateur et le serveur : c'est le vrai bénéfice (aujourd'hui `mergePrintHistory`, `mergeAdminAssessmentDates`, `mergePedagogicalDocuments` sont déjà partagés client/API en TypeScript ; Rust rend ce partage vérifiable par le compilateur).

## 3. Phases

### Phase 0 — Fondations (2 semaines)

1. Espace de travail `crates/cahier-core` (bibliothèque pure, `#![no_std]` non requis), `crates/cahier-wasm` (liaisons `wasm-bindgen`, `serde-wasm-bindgen`).
2. Contrats : générer les types Rust depuis les schémas existants (`zod` → JSON Schema → `typify`), ou l'inverse avec `ts-rs` une fois Rust source de vérité. Les types `LessonsData`, `AppConfig` (sous-ensembles synchronisés) et `PrintHistory` d'abord.
3. Chaîne : `wasm-pack build --target web`, chargement **paresseux** (`import()`) pour respecter le plafond de 90 kB gzip par fragment ; `cargo test`, `cargo clippy -D warnings`, `cargo fmt --check` ajoutés à la CI.
4. Banc d'équivalence : chaque fonction migrée tourne en double (TS et WASM) sur les jeux de données des tests et des bancs ; toute divergence échoue.

### Phase 1 — Calculs d'impression (2 à 3 semaines)

Pourquoi d'abord : code numérique pur, chaud (recherche de mise en page, simulation de fragmentation appelée des dizaines de fois par impression), déjà couvert par `test-print-flow`, `test-print-engine`, `test-print-page-offset`.

- `pagination/flow.ts` (`simulateFlow`, `justifyFlow`, `chooseSessionSplits`), `paginate.ts`, `search.ts` (grille 891 simulations).
- `pageOffset.ts` (pages précédant un tirage partiel).
- les signatures de séance (double hachage 32 bits de type FNV) et `mergePrintHistory`.

La mesure DOM (`measureDomFlow`) reste en TypeScript : Rust ne reçoit que des hauteurs.

### Phase 2 — Projection et édition du cahier (3 à 4 semaines)

- `lessonRows` (projection préordre), `contentNumbering`, `classSessionDates`, `filterLessonsByDates` / `createPrintSelection`.
- Planificateurs de déplacement : `planContentDrop`, `planStructureDrop`, `planContentMove`, `planContentTransfer`. Ils sont purs (entrée → plan) ; l'application sur le brouillon Immer (`applyContentDrop`) reste en TypeScript, car un brouillon Immer ne traverse pas la frontière WASM.
- Contrainte : copies de données à la frontière. On transmet le cahier une fois par version (identité de tableau, comme le cache faible actuel de `buildLessonRows`) et on garde un handle côté WASM.

### Phase 3 — Synchronisation et API (3 semaines)

- Fusions (`mergeSyncableSettings`, `mergeStudentFollowUpRecords`, `mergePedagogicalDocuments`, `reconcileClassRosters`, `mergePrintHistory`) et validation (`api/_lib/validate.ts`).
- Côté Vercel : le même module WASM chargé dans Node (ou `napi-rs` si le démarrage à froid l'exige — à mesurer).
- Gain attendu : une seule implémentation des règles de fusion, testée par propriétés (`proptest` : commutativité, idempotence, absence de perte).

### Phase 4 — Diagnostic pédagogique et assistant (3 semaines)

`domain/intelligence/pedagogicalBrain`, `domain/assistant/companionBrain` et `companionDecision`, `domain/calendar`. Les textes (copies FR/AR/EN) restent dans `src/features/assistant` : Rust produit des décisions typées, jamais des phrases.

### Phase 5 — Optionnelle : coque native

Évaluer Tauri 2 (Android/iOS/bureau) en remplacement de Capacitor **uniquement** si un besoin natif l'impose (impression PDF hors WebView, accès fichiers). Le greffon `NativePrint` serait à réécrire. Décision séparée, non requise par les phases 1–4.

## 4. Critères de passage et d'arrêt

Une phase n'est livrée que si :

- le banc d'équivalence TS/WASM est vert sur 100 % des cas ;
- le gain mesuré (bancs existants, Web Vitals INP) dépasse 30 % sur la fonction migrée, ou le partage client/API supprime une duplication réelle ;
- le budget de bundle reste respecté (WASM chargé à la demande, pas dans le premier affichage) ;
- l'ancienne implémentation TypeScript est **supprimée** dans la même livraison (pas de double maintenance durable).

On s'arrête si une phase ne montre aucun gain mesurable : le domaine TypeScript actuel est sain, et la migration n'est pas un objectif en soi.

## 5. Hors périmètre, assumé

- Composants React, Radix, `framer-motion`, `cmdk`, `sonner`, `react-modal-sheet` : accessibilité et micro-interactions déjà conformes à la charte (§2, §4, §12 d'AGENTS.md).
- KaTeX et la typographie bilingue : aucun équivalent Rust de qualité égale pour le rendu HTML.
- Firebase/Firestore client : SDK JavaScript officiel.
- i18n et constantes de programmes : données JSON/TS, pas de logique.

## 6. Risques

| Risque | Parade |
| --- | --- |
| Poids du WASM (150–300 kB gzip) | Chargement différé par fonctionnalité, `wasm-opt -Oz`, `lto = true`, `panic = "abort"`. |
| Coût de sérialisation à la frontière | Handles persistants, `serde-wasm-bindgen` plutôt que JSON, appels groupés. |
| WebView Android anciennes | Capacitor 7 exige une WebView récente ; WASM y est pris en charge. Repli TS conservé tant que la phase n'est pas validée. |
| Débogage | Cartes de sources DWARF en développement, journalisation via `console_error_panic_hook`. |
| Compétences de l'équipe | Phases courtes, revues croisées, Rust limité à du code pur sans asynchronisme. |

## 7. Calendrier indicatif

| Phase | Durée | Livrable |
| --- | --- | --- |
| 0 | 2 sem. | Crates, CI, banc d'équivalence |
| 1 | 2–3 sem. | Impression en WASM |
| 2 | 3–4 sem. | Projection et déplacements |
| 3 | 3 sem. | Fusions partagées client/API |
| 4 | 3 sem. | Diagnostic et assistant |
| 5 | à décider | Coque native éventuelle |

Total phases 0–4 : environ 13 à 15 semaines pour une personne, révisable après la phase 1.
