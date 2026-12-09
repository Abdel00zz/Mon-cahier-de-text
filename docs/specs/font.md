# Les polices — rôles, styles typographiques, chargement et licences

Ce document décrit **la politique typographique de l’application** : quelle
famille sert à quoi, comment l’enseignant choisit le style de son contenu,
comment l’arabe et le latin cohabitent dans la même ligne, comment une police
arrive sur l’appareil et quelles licences couvrent chaque fichier.

Pour les tailles et les contrastes, voir `style.md` ; pour le papier, voir
`peint.md` ; pour les ressources livrées, voir `public.md`.

| Terme | Sens exact dans ce document |
|---|---|
| **Rôle** | Un usage nommé (corps, titre, contenu, document, chasse fixe), jamais une famille en dur |
| **Pile** | La liste de familles essayées dans l’ordre |
| **Plage de caractères** | L’intervalle Unicode qu’un fichier de police couvre réellement |
| **Style typographique** | Le quatuor de familles (titres et corps, latin et arabe) choisi pour le contenu |

---

## 1. La règle fondatrice : un rôle, jamais une famille

Aucun composant ne choisit une famille. Il choisit un **rôle**, résolu par la
politique typographique (`typography.css`).

| Rôle | Usage |
|---|---|
| **Interface** | Corps de l’application, boutons, champs, menus, en-têtes de colonnes |
| **Titre** | Titres d’écran et de section |
| **Contenu** | Tableau du cahier, fenêtre Contenu, titre de la classe dans l’éditeur |
| **Document** | Feuilles de devoir et cahier imprimé |
| **Chasse fixe** | Repères techniques : sigles DÉF, EXO…, repères A, 1, i, pages, horaires |
| **Retour** | Messages courts, états de synchronisation |

---

## 2. Deux familles de polices : l’interface fixe, le contenu au choix

### 2.1 L’interface (fixe)

| Écriture | Titres | Corps |
|---|---|---|
| Latin | Plus Jakarta Sans | Inter |
| Arabe | Alexandria | IBM Plex Sans Arabic |

Repères techniques : **JetBrains Mono** (chasse fixe, chiffres tabulaires).

Le **thème** (Réglages › Apparence) ne change que les **couleurs** : aucune
palette ne déclare de police.

### 2.2 Le contenu : six styles typographiques

L’enseignant choisit un style dans **Réglages › Apparence › Style
typographique**. Il s’applique au cahier à l’écran, au tableau, aux documents
et **à l’impression**. Il est propre à l’appareil, comme le thème.

| Style | Titres latins | Corps latin | Titres arabes | Corps arabe |
|---|---|---|---|---|
| **Jakarta & Inter** (défaut) | Plus Jakarta Sans | Inter | Alexandria | IBM Plex Sans Arabic |
| **Fira Humanist** | Fira Sans | Fira Sans | Cairo | IBM Plex Sans Arabic |
| **Jakarta & DM** | Plus Jakarta Sans | DM Sans | Readex Pro | IBM Plex Sans Arabic |
| **Outfit & Manrope** | Outfit | Manrope | Alexandria | Cairo |
| **Éditorial Serif** | Source Serif 4 | Source Sans 3 | Cairo | IBM Plex Sans Arabic |
| **Geist System** | Geist | Inter | Alexandria | Readex Pro |

Mécanique :

1. Le style est un attribut `data-typography` posé sur `<html>` **avant le
   premier rendu** (script de démarrage), puis tenu par le contrôleur
   d’apparence : aucun saut de police à l’ouverture.
2. Chaque style définit quatre jetons `--typo-*`. La **portée contenu** (tableau,
   fenêtre Contenu, titre de l’éditeur, devoirs, impression) remappe les racines
   de rôle sur ces jetons ; les en-têtes de colonnes reviennent explicitement à
   l’interface.
3. La liste des styles vit à un seul endroit côté code
   (`constants/contentTypography.ts`) ; le script de démarrage en garde une
   copie vérifiée par les tests.

### 2.3 L’inversion de la pile selon la direction

| Direction | Pile du corps |
|---|---|
| Latin (gauche à droite) | Famille latine d’abord, arabe ensuite, puis système |
| Arabe (droite à gauche) | Famille arabe d’abord, latine ensuite, puis système |

L’inversion se recalcule à **chaque frontière de langue ou de direction**, y
compris à l’entrée de la portée contenu : un cahier français dans une interface
arabe garde ses polices latines, et inversement.

---

## 3. L’arabe

1. **Les fichiers latins ne couvrent pas l’arabe, et inversement.** Chaque face
   déclare une plage de caractères limitée à son écriture : un texte arabe
   retombe sur la famille arabe de la pile, **sans règle de langue**.
2. **Pas d’italique synthétique.** La composition arabe reste droite.
3. **Pas d’interlettrage** sur les libellés arabes.

---

## 4. L’éditeur et le papier

| Élément | Rôle |
|---|---|
| Chapitres, évaluations, sections, sous-sections | Titres du style |
| Titres d’items, descriptions, remarques | Corps du style |
| Pastilles DÉF, EXO…, repères A, 1, i, pages du manuel | JetBrains Mono |
| Numéros de page imprimés, horaires de l’emploi du temps | JetBrains Mono |
| Formules | Polices KaTeX (aucune règle de texte ne s’y applique) |

Avant de mesurer la pagination ou d’afficher le tableau, l’application **attend
les faces du style actif** : titres et corps dans chaque écriture, plus
JetBrains Mono. Sans cette attente, la première page pourrait sortir dans une
police de substitution.

**Fontes réelles dans le PDF.** Chrome intègre une police *variable* au PDF
sous forme de glyphes vectoriels (Type 3) : sans hinting, le texte est moins
net dans Acrobat ou Aperçu. Le papier utilise donc des **instances statiques**
des mêmes dessins (`src/styles/printFonts.css`, familles « … Print », paquets
`@fontsource/*`), que Chrome intègre comme vraies polices TrueType (CID),
sélectionnables et nettes à toute échelle. Fira Sans et IBM Plex Sans Arabic,
déjà statiques, servent telles quelles.

| Règle | Détail |
|---|---|
| Portée | `.print-document` et `.pedagogical-print-root` basculent sur les jetons `--typo-print-*` ; l’écran n’en télécharge aucune |
| Chargement | `preparePrintContent` charge les faces du style (`contentFontRequests(…, { print: true })`), plus celles du pied de page, qu’une boîte de marge `@page` ne charge jamais seule |
| Hors ligne | Instances mises en cache à l’usage ; à défaut, le papier retombe sur les faces de l’écran |
| Contrôle | `pdffonts` sur un PDF du cahier : aucune police « Type 3 » |

---

## 5. Chargement

| Règle | Détail |
|---|---|
| **Aucun service distant** | Toutes les polices sont embarquées (`fonts.css`) |
| **Affichage immédiat** | `font-display: swap` sur chaque face |
| **Plage déclarée** | Le navigateur ne télécharge que les faces réellement employées |
| **Hors ligne** | Interface, style par défaut et JetBrains Mono sont pré-téléchargés ; les familles des autres styles et les instances statiques du papier sont chargées à la demande puis gardées en cache |

---

## 6. Licences

Toutes les polices embarquées sont sous **SIL Open Font License 1.1**. Les
mentions de droits et le texte de la licence sont dans
`public/licenses/fonts.txt` ; IBM Plex Sans Arabic a sa licence à côté de ses
fichiers (`public/fonts/`). Aucune police n’est modifiée.

---

## 7. Ce qu’il ne faut pas faire

| Erreur | Conséquence |
|---|---|
| Écrire une famille dans un composant | La politique devient incohérente |
| Déclarer une police dans un thème | Le thème ne doit changer que les couleurs |
| Composer de l’arabe dans une police latine | Substitution silencieuse, attaches cassées |
| Ajouter un interlettrage ou un italique à l’arabe | Lettres détachées, ligatures déformées |
| Charger une police depuis un service distant | Papier faux hors ligne |
| Mettre une phrase entière en chasse fixe | La chasse fixe est réservée aux repères |

---

## 8. Invariants

1. **Un composant choisit un rôle, jamais une famille.**
2. **L’interface a des polices fixes ; le contenu suit le style choisi.**
3. **Le thème ne change que les couleurs.**
4. **La pile s’inverse selon la direction du texte**, à chaque frontière.
5. **Une police latine ne couvre pas l’arabe** : la substitution est déclarée.
6. **Les repères techniques sont en JetBrains Mono.**
7. **Les formules gardent leurs propres fontes.**
8. **Rien ne vient d’un service distant ; chaque police a sa licence.**
