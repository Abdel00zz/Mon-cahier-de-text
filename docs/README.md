# Documentation — Mon cahier de textes

Index court de la documentation active. L'historique (audits datés, anciens rapports qualité et aperçus) est conservé dans [`archive/`](archive/).

## Points d'entrée

| Besoin | Document / Dossier |
| --- | --- |
| Vision technique, phases, jalons et budgets | [**Feuille de route (`ROADMAP.md`)**](ROADMAP.md) |
| Comprendre les couches, l'infrastructure et le contrat d'évaluation | [`architecture/`](architecture/) — [Architecture](architecture/architecture.md) · [Infrastructure](architecture/infrastructure.md) · [Workflow évaluations](architecture/workflow-evaluations.md) |
| Rédiger un contenu pédagogique, formules mathématiques et design des modales | [`guides/`](guides/) — [Contenus](guides/guide-contenue.md) · [Design des modales](guides/modal-design-system.md) · [Bulletins JSON](guides/bulletin-officiel-json.md) · [Maths](guides/math.md) · [Formation](guides/formation-cahier.md) |
| Déployer, sauvegarder Firestore, configurer l'authentification et les notifications | [`operations/`](operations/) — [Vercel & Cloud](operations/deploiement-vercel-cloud.md) · [Sauvegarde Firebase](operations/firebase-backup.md) · [Connexion Firebase](operations/firebase-sign-in.md) · [Notifications push](operations/notifications-push.md) · [Sécurité sync admin](operations/admin-sync-safety.md) |
| Spécifications produit, design system, éditeur et workflows | [`specs/`](specs/) — [L'esprit](specs/esprit.md) · [Éditeur tableau](specs/tabel.md) · [Workflow](specs/workflow.md) · [Polices](specs/font.md) · [Design](specs/design.md) |
| Audits datés, rapports qualité historiques et maquettes | [`archive/`](archive/) — [Audits](archive/audits/) · [Qualité](archive/quality/) · [Aperçus](archive/previews/) · [Maquette](archive/maquette/) |

Pour les commandes locales et la chaîne qualité (`npm run check`), se référer au [`README.md`](../README.md) à la racine du dépôt.
