# Les notifications — techniques, messages et circuits

Ce document décrit **comment l’application prévient l’enseignant** : ce qui
déclenche une notification, comment elle est calculée, par quels canaux elle
part, ce qu’elle contient, ce qu’elle ne contient jamais, et comment elle ramène
l’utilisateur au bon endroit.

Il décrit des circuits et des règles, sans citer de fichier. Pour le compagnon
(qui parle dans l’application), voir `bot.md` ; pour les échéances officielles,
voir `bulletin.md` ; pour le cloud, voir `cloude.md`.

Vocabulaire employé :

| Terme | Sens exact dans ce document |
|---|---|
| **Rappel** | Une notification **calculée** à partir de l’emploi du temps, sur l’appareil et, page fermée, par le serveur |
| **Message** | Une notification **envoyée par la direction**, avec un état de lecture |
| **Abonnement** | L’inscription Web Push d’un appareil (point d’arrivée et clés du navigateur) |
| **Pastille** | Le compteur sur l’icône de l’application |
| **Cible** | La destination ouverte quand on touche la notification |
| **Réclamation** | Le verrou qui empêche deux onglets de diffuser le même rappel |
| **Fenêtre de fraîcheur** | La tolérance de temps pendant laquelle un rappel est encore valable |

---

## 1. Deux natures, deux techniques

| | Rappel de séance | Message de la direction |
|---|---|---|
| Origine | Calcul local (emploi du temps, calendrier, cahier) | Serveur, sur décision humaine |
| Transport | Service worker de la PWA (page vivante) | Web Push standard (VAPID), affiché par le service worker |
| Fonctionne hors ligne | Oui, entièrement | Non (le message doit d’abord arriver) |
| Fonctionne application fermée | Oui si un planificateur est branché au serveur ; sinon page ouverte seulement | Oui, sur Android, ordinateur et iPhone/iPad installés |
| Compteur de pastille | Ne touche jamais le compteur | Seule source du compteur |
| Contenu | Titre et corps calculés dans la langue de l’application | Titre et corps rédigés par la direction |

Principe structurant : **un rappel n’augmente jamais le compteur de messages**.
Mélanger les deux rendrait le compteur faux, et un compteur faux ne sert plus à
rien.

---

## 2. Les six natures de notification

| Nature | Déclencheur | Intention |
|---|---|---|
| `session-reminder` | Une séance va se terminer | « Pensez à renseigner la séance » |
| `missing-date` | Une séance est terminée sans contenu daté | « Cette séance n’a pas encore de trace » |
| `lateness` | Réservé : le retard est signalé par le robot, dans l’application | « Votre cahier attend une mise à jour » |
| `assessment` | Réservé : l’échéance est signalée par le robot, dans l’application | « Un devoir approche » |
| `admin` | Message de la direction | « La direction vous a écrit » |
| `test` | Vérification manuelle | « Vos notifications fonctionnent » |

Chaque nature a une **étiquette** par défaut : deux notifications de même
étiquette **se remplacent** au lieu de s’empiler. Trois rappels de la même
séance ne laissent donc qu’une ligne dans le volet.

---

## 3. Le calcul des rappels

### 3.1 Les conditions d’un jour actif

Un rappel ne se calcule que si **toutes** ces conditions sont réunies :

| Condition | Détail |
|---|---|
| Jour travaillé | Ni repos hebdomadaire, ni férié, ni vacances |
| Enseignant présent | Aucune absence justifiée sur la période |
| Année scolaire | Le jour est dans l’année effective |
| Classe connue | Le créneau correspond à une classe existante |
| Créneau valide | Jour et heure connus, après normalisation de l’horloge de référence |

Sinon, le moteur renvoie un **silence motivé** : il sait pourquoi il se tait, et
il reprogramme son prochain réveil.

### 3.2 Les deux rappels d’une séance

| Rappel | Moment | Contenu |
|---|---|---|
| **Fin proche** | `fin − préavis` | Titre « Fin de séance dans n min », puis la classe et l’action à faire |
| **Date manquante** | `fin + grâce` | Titre « Séance à dater », puis la classe, une seule fois |

| Réglage | Défaut | Bornes |
|---|---|---|
| Préavis | **5 minutes** | 1 à 10 minutes |
| Grâce avant rappel de date manquante | 5 minutes | 1 à 30 minutes |
| Rappel de fin | Activé | — |
| Rappel de date manquante | Activé | — |
| Silence pendant les vacances | Activé | — |

Une ancienne valeur par défaut d’une minute est **migrée** vers cinq : une
minute est trop court pour reposer le téléphone et reprendre la main. Un choix
ultérieur explicite reste respecté.

### 3.3 La fenêtre de fraîcheur

Android et iOS gèlent une page masquée : au réveil du téléphone, l’instant exact
du rappel est souvent passé. La fenêtre en tient compte :

| Rappel | Valable |
|---|---|
| Fin proche | de `fin − préavis` jusqu’à la sonnerie, avec le temps restant réel |
| Date manquante | pendant une heure à partir de `fin + grâce` |

1. Le registre des réclamations garantit **une seule** diffusion par séance.
2. Un rappel de fin ne sonne **jamais** après la fin de la séance.
3. Il quitte le volet dès que l’application est ouverte.

Le réveil suivant est programmé au plus proche parmi : début de séance, fin de
séance, instant de rappel, ou minuit local.

### 3.4 Le minuit qui n’est pas à minuit

Le passage au jour suivant est calculé par **recherche dichotomique** sur la
date marocaine, jamais par un ajout de 24 heures : le Maroc change d’offset
saisonnièrement, et une soustraction fixe produirait des rappels décalés deux
fois par an.

---

## 4. Pourquoi plus d’application native

L’application Android (Capacitor) a été retirée : une seule application, la
**PWA**, installée depuis le navigateur sur Android, ordinateur et iPhone/iPad.
Le serveur garde, le temps que les anciennes installations disparaissent,
l’envoi FCM vers les APK déjà inscrits ; aucun nouvel APK n’est publié.

Ce qui remplace le natif :

| Besoin | Technique web |
|---|---|
| Messages application fermée | Web Push (RFC 8030) signé VAPID |
| Pastille sur l’icône | API Badging (`setAppBadge`), depuis la page ou le service worker |
| Retour haptique | API Vibration (Android) ; interrupteur système sur iOS 18+ |
| Impression | Dialogue d’impression du navigateur |
| Réseau | Événements `online` / `offline` |

---

## 5. Le web et l’ordinateur

| Élément | Règle |
|---|---|
| Transport distant | **Web Push** : abonnement navigateur, clé publique VAPID fournie par le serveur |
| Notifications locales | Rappels affichés par le service worker tant que **la page vit** |
| Page fermée | Les messages de la direction arrivent ; les rappels de séance aussi, si le planificateur est branché |
| iOS | Notifications uniquement si la page est **installée** sur l’écran d’accueil (iOS 16.4+) |
| Permission refusée | Les couches internes (message à l’écran, vibration, pastille) restent le signal de base |
| Service worker absent | Aucune exception : l’envoi local renvoie simplement « non envoyé » |
| Serveur sans clés VAPID | L’inscription répond « non configurée » ; les rappels locaux continuent |

Sur un ordinateur, la même mécanique s’applique : une notification du système
apparaît dans le centre de notifications du système d’exploitation.

**Une notification visible à chaque envoi.** Chrome et Safari révoquent un
abonnement qui reçoit des push silencieux : la synchronisation du compteur
seul n’est donc jamais envoyée à un navigateur, la pastille se recale à
l’ouverture.

**Rappels application fermée.** Un planificateur extérieur réveille le serveur
chaque minute. Celui-ci applique les **mêmes règles et les mêmes textes** que la
page au cahier synchronisé, et pousse un Web Push à l’heure dite, une fois par
séance. Le rappel porte la même étiquette que le rappel local : les deux ne font
qu’une ligne. Cahier à l’écran, il passe sans son et se retire. Sans
planificateur, l’écran des réglages indique « Application ouverte ».

---

**Durée de vie et nouvel essai.** Un message de la direction attend un téléphone
éteint pendant **sept jours**. Si le service de push répond « occupé » (429) ou
« en panne » (5xx), un seul nouvel essai est fait. Les refus sont journalisés
avec le nom du service et son code, sans l’adresse de l’appareil.

**Messages lus.** Quand le compteur revient à zéro, l’annonce quitte aussi le
volet du téléphone.

---

## 6. Les variables du serveur

| Variable | Rôle |
|---|---|
| `WEB_PUSH_PUBLIC_KEY` | Clé publique VAPID, transmise aux navigateurs |
| `WEB_PUSH_PRIVATE_KEY` | Clé privée VAPID, signe chaque envoi (secret) |
| `WEB_PUSH_SUBJECT` | `mailto:` ou URL `https` du responsable, exigé par les services de push ; à défaut, l’adresse publique du site |
| `CRON_SECRET` | Secret du planificateur des rappels ; absent, la route reste fermée |

La paire se génère une fois (`npx web-push generate-vapid-keys`). Changer la
paire invalide les abonnements : chaque appareil se réinscrit seul à sa
prochaine ouverture.

---

## 7. Les messages de la direction

### 7.1 Le circuit

| # | Étape | Détail |
|---|---|---|
| 1 | Rédaction | La direction écrit un titre (80 caractères au plus) et un message (1 200 au plus) |
| 2 | Enregistrement | Le message rejoint la conversation du professeur, horodaté |
| 3 | Compteur | Le nombre de messages en attente est recalculé et publié |
| 4 | Envoi | Une notification distante est tentée vers chaque appareil lié |
| 5 | Repli | Sans appareil joignable, le message reste **disponible dans l’application** |

Le compteur affiché est **toujours** celui du serveur, jamais le nombre de
notifications envoyées. Un message lu sur un appareil décrémente le compteur de
tous les autres.

### 7.2 La liaison d’un appareil

| Règle | Détail |
|---|---|
| Identité | Un appareil est identifié par l’empreinte de son jeton, pas par le jeton lui-même |
| Liaison | Une valeur aléatoire, renvoyée à l’appareil : c’est elle qui autorise l’affichage |
| Propriétaire | Un même appareil ne peut appartenir qu’à un compte à la fois ; le transfert est atomique |
| Installation | Une réinstallation remplace l’ancien enregistrement de la même installation |
| Limite | **5 appareils** par compte |
| Rotation du jeton | Le jeton change ⇒ l’ancienne liaison est effacée, une réinscription silencieuse est déclenchée |
| Désabonnement | Vérifié par la liaison : un désabonnement tardif ne peut pas retirer une liaison plus récente |
| Jeton révoqué | Un refus explicite du service de messagerie marque l’appareil comme mort ; un simple refus de format ne le fait pas |

### 7.3 La validation par le service worker

Le serveur joint la **liaison** de l’appareil au message chiffré. Le service
worker la compare à celle reçue de la page lors de l’inscription : un push qui
ne porte pas la liaison courante (autre compte sur ce navigateur) n’est pas
affiché. Le texte est composé par le serveur dans la langue de l’appareil,
sans contenu de message.

### 7.4 Le compteur partagé

Un message de type « synchronisation de compteur » est envoyé après un accusé de
lecture. Il est envoyé en priorité **basse** et peut être remplacé par un
message plus récent : une confirmation tardive ne doit jamais remplacer un
message neuf en attente.

---

## 8. L’anti-doublon

Un même rappel peut être calculé par plusieurs onglets, ou par l’application et
un onglet resté ouvert.

| Mécanisme | Rôle |
|---|---|
| Verrou du navigateur | Sérialise la décision entre onglets coopératifs |
| Repli local | Un registre local borné (256 entrées) et une durée de vie de 48 heures |
| Réclamation en mémoire | Garantit la déduplication même si le stockage est indisponible |
| Revalidation avant diffusion | L’instant **et** la preuve de date sont revérifiés juste avant l’envoi : un verrou qui a retardé l’envoi ne fait pas sonner un rappel périmé |

Une réclamation échouée est **rendue** : un échec d’envoi ne doit pas empêcher
une tentative ultérieure légitime.

---

## 9. Le contenu d’une notification

| Contrainte | Valeur | Raison |
|---|---|---|
| Titre | 72 caractères au plus | Lisible dans le volet |
| Corps | 180 caractères au plus | Deux lignes sur la plupart des appareils |
| Étiquette | 96 caractères au plus | Remplacement correct |
| Langue | Celle de l’application, détectée à défaut par le texte | Cohérence avec l’interface |
| Sens d’écriture | Droite à gauche en arabe | Lisibilité |
| Actions | « Ouvrir » et « Fermer » (ou « Ouvrir le cahier ») | Agir sans ouvrir l’application |
| Vibration | Trois impulsions courtes si activée | Signal discret, jamais par défaut |
| Horodatage | Celui du fait, jamais celui de l’envoi | Ordre chronologique honnête |

Une notification n’affiche **jamais** de nom d’élève, de note, ni de contenu
pédagogique détaillé : seulement des classes et une action à faire.

---

## 10. La cible et le retour dans l’application

| Destination | Ouverture |
|---|---|
| Une classe précise | Le cahier de cette classe |
| Les paramètres | Les paramètres |
| Rien de précis | L’accueil |

Règles de navigation :

1. **La cible est validée par une liste blanche** : une adresse non reconnue
   ramène à l’accueil. Une notification ne peut pas ouvrir une page arbitraire.
2. **La fenêtre existante est réutilisée** : on ne crée pas un second document,
   et un brouillon en cours n’est pas perdu.
3. **La console d’administration n’est jamais visée.**
4. **Le message est ouvert immédiatement** si l’application est déjà active,
   sans attendre l’écran de la boîte.

---

## 11. Le parcours d’activation

| Étape | Ce qui est demandé | Ce qui est expliqué |
|---|---|---|
| 1 | Rien | L’application **explique le bénéfice** avant toute fenêtre système |
| 2 | Autorisation des notifications | Rappels de séance et messages de la direction |
| 3 | Abonnement Web Push (même geste) | Les messages peuvent arriver application fermée |

Deux refus, deux issues propres :

| Refus | Conséquence | Ce que voit l’enseignant |
|---|---|---|
| Autorisation refusée | Aucun rappel système | Message à l’écran, pastille et vibration restent |
| Abonnement impossible | Rappels locaux seulement | « Connecter les messages » reste proposé |

L’état réel est **toujours** relu, jamais supposé : une autorisation accordée
puis retirée dans les réglages du site est détectée au lancement suivant.

---

## 12. Les états affichés

| Information | Signification |
|---|---|
| Supporté / non supporté | L’appareil peut-il afficher une notification ? |
| Permission | Accordée, refusée, ou jamais demandée |
| Messages de l’administration | Abonnement Web Push inscrit sur le serveur, ou à connecter |
| Motif | Pourquoi l’activation n’a pas abouti (`refus`, `fermeture`, `installation requise`, `indisponible`) |

Un motif lisible évite le pire des messages : « échec » sans explication.

---

## 13. Pannes et dégradations

| Panne | Comportement |
|---|---|
| Messagerie non configurée côté serveur | L’inscription répond « non configurée » ; l’application continue |
| Réseau absent | Les rappels de la page ouverte continuent (ils sont locaux) |
| Appareil non joignable | Le message reste dans l’application |
| Limite de 5 appareils atteinte | Refus explicite, avec la possibilité de nettoyer |
| Compte supprimé | L’inscription échoue proprement |
| Jeton révoqué | L’appareil est retiré, une réinscription est tentée |
| Service worker absent | Aucune notification web ; aucun plantage |
| Notification refusée au dernier moment | L’envoi renvoie « non envoyé » ; les couches internes restent |

Aucune de ces pannes ne bloque un écran, ni n’empêche d’enregistrer une séance.

---

## 14. Branchements réciproques

| Circuit | Dépend de | Déclenche |
|---|---|---|
| Calculateur de rappels | Emploi du temps, calendrier, absences, cahier | Rappel de fin, rappel de date manquante |
| Planificateur de premier plan | Visibilité, réseau, économie de données | Réveil borné, sans scrutation quand l’onglet est masqué |
| Anti-doublon | Verrou, registre local, instant | Diffusion unique |
| Web Push | Liaison d’appareil, clés VAPID, compteur serveur | Notification de message, pastille |
| Pastille | Compteur du serveur | Nombre sur l’icône, remis à zéro après lecture |
| Boîte de messages | Réseau, session | Lecture, accusé, compteur |
| Compagnon | État des notifications, messages non lus | Demande d’activation, sujet « lire la réponse » |
| Conversation | Message envoyé, réponse | Fil de discussion, compteurs de demandes |
| Impression et édition | Aucun | Rien : une notification ne touche jamais un cahier |

---

## 15. Invariants

1. **Un rappel ne touche jamais le compteur de messages.**
2. **Le compteur vient du serveur**, jamais du nombre de notifications reçues.
3. **Un rappel ne sonne pas après la fin de la séance.**
4. **Un même rappel ne part qu’une fois**, quel que soit le nombre d’onglets.
5. **Une panne de notification ne bloque jamais l’application.**
6. **Aucune notification ne contient de nom d’élève, de note ou de contenu de
   cours.**
7. **La cible est validée** ; la console d’administration n’est jamais visée.
8. **Un appareil appartient à un seul compte**, et son transfert est atomique.
9. **La limite de 5 appareils** est explicite, jamais silencieuse.
10. **L’autorisation est demandée avec une explication**, et son refus dégrade
    proprement.
11. **Un rappel est idempotent** : replanifier ne duplique pas.
12. **Le passage au jour suivant tient compte du fuseau marocain.**
13. **Une confirmation tardive ne remplace pas un message neuf.**
