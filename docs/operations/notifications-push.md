# Notifications — exploitation

## Modèle actuel

| Couche | Déclencheur | Application fermée ? | Autorité |
| --- | --- | --- | --- |
| Rappel local de séance | `useSessionAlerts` + service worker | Non : tant que la page vit | appareil courant |
| Rappel de séance du serveur | planificateur → `/api/reminders` → Web Push | Oui, si le planificateur est branché | cahier synchronisé, `reminders:agenda` |
| Web Push (PWA) | `/api/notify` (`webSubscribe`, `webTest`…) + `web-push` (VAPID) | Oui, appareil inscrit | `push:native-owners`, `push:native:<téléphone>` |
| FCM (anciens APK) | `/api/notify` (routes natives) + FCM HTTP v1 | Oui | même registre ; aucun nouvel APK publié |

La permission, l’abonnement `PushManager` et l’inscription serveur sont trois
états distincts ; l’écran des paramètres les affiche sans redemander la
permission.

## Mise en service

1. Générer une paire VAPID une seule fois :

   ```bash
   npx web-push generate-vapid-keys
   ```

2. Déclarer sur Vercel (Production et Preview) : `WEB_PUSH_PUBLIC_KEY`,
   `WEB_PUSH_PRIVATE_KEY` (secret) et `WEB_PUSH_SUBJECT` (`mailto:` du
   responsable).
3. Redéployer. Sans ces variables, `webConfig` répond « non configuré » et les
   rappels locaux continuent seuls.

Changer la paire invalide les abonnements : chaque appareil se réinscrit seul à
sa prochaine ouverture (la page compare la clé de l’abonnement à celle du
serveur).

## Flux d’activation

1. L’enseignant appuie sur « Activer les rappels » (geste explicite).
2. Le navigateur demande la permission.
3. La page lit la clé publique (`webConfig`), crée l’abonnement
   (`userVisibleOnly`) et l’inscrit (`webSubscribe`) avec un identifiant
   d’installation : une réinstallation remplace l’ancienne entrée de cet appareil.
4. Le serveur rend une **liaison** ; la page la transmet au service worker
   (`PUSH_BINDING`), qui la garde dans le cache `cdt-push-meta-v1`.
5. À chaque ouverture et retour en ligne, la page se réinscrit en silence si
   l’abonnement a changé.

À la désactivation, l’abonnement est retiré des deux côtés ; une coupure réseau
laisse une entrée de nettoyage locale, rejouée à l’ouverture suivante.

## Envoi

- Une notification **visible** à chaque push : Chrome et Safari révoquent les
  abonnements qui reçoivent des push silencieux. La synchronisation du seul
  compteur (`badge-sync`) n’est donc jamais envoyée à un navigateur.
- Texte composé par le serveur dans la langue de l’appareil, sans le contenu du
  message.
- TTL sept jours pour un message (5 min pour un test, le temps utile pour un rappel), urgence haute, `Topic` `cahier-inbox` : un
  nouveau message remplace celui en attente.
- Réponse 404/410 du service de push : l’appareil est retiré du registre.

## Rappels de séance application fermée

Le code est en place ; il reste éteint tant que `CRON_SECRET` est absent. Rien
n’est déclaré dans `vercel.json` : une tâche par minute y ferait **échouer le
déploiement** sur l’offre gratuite (une exécution par jour au plus).

### Mise en service

1. Vérifier d’abord les clés VAPID (« Mise en service » ci-dessus) : le bouton
   « Tester les rappels » doit annoncer un test envoyé par le serveur.
2. Créer un secret :

   ```bash
   openssl rand -hex 32
   ```

3. Le déclarer sur Vercel, en Production : `CRON_SECRET`, puis redéployer.
4. Brancher **un** planificateur, chaque minute, sur
   `https://<domaine>/api/reminders` avec l’en-tête
   `Authorization: Bearer <CRON_SECRET>` :

   | Planificateur | Réglage |
   | --- | --- |
   | cron-job.org (gratuit) | Nouvelle tâche, toutes les minutes ; l’en-tête se met dans l’onglet avancé |
   | Vercel Cron (offre Pro) | `"crons": [{ "path": "/api/reminders", "schedule": "* * * * *" }]` dans `vercel.json` ; Vercel envoie l’en-tête seul |
   | QStash | Schedule `* * * * *`, en-tête `Upstash-Forward-Authorization` ; 1 440 appels par jour, au-delà des 1 000 gratuits |

5. Contrôler : la réponse est `{"ok":true,"due":0,"sent":0}`. Dans Paramètres →
   Notifications → « À savoir », « Fin de séance » passe à « Même application
   fermée ».

| Réponse | Sens |
| --- | --- |
| 200 | Passage fait. `due` : rappels examinés, `sent` : notifications envoyées |
| 401 | En-tête absent ou secret différent |
| 503 | `CRON_SECRET` absent ou trop court, ou clés VAPID absentes |

Pour arrêter : suspendre la tâche. Les rappels locaux continuent et, deux heures
plus tard, les réglages n’annoncent plus de rappel application fermée.

### Fonctionnement

- L’agenda (`reminders:agenda`) est refait toutes les 30 minutes : un nouvel
  horaire est pris en compte au plus tard une demi-heure après sa synchronisation.
  Entre deux, un passage sans rappel ne lit qu’un document.
- Au moment d’envoyer, préférences, absences, vacances, compte bloqué et dates
  du cahier sont relus.
- Chaque rappel est marqué fait **avant** l’envoi, sous verrou : un incident peut
  en perdre un, jamais le faire sonner deux fois.
- Un passage manqué est rattrapé tant que le rappel a un sens (jusqu’à la
  sonnerie, ou une heure pour une séance sans date).
- L’heure est celle du téléphone, transmise à chaque ouverture : un serveur aux
  tables de fuseaux anciennes ignorerait le passage du Maroc à GMT de
  septembre 2026. Un appareil pas encore rouvert suit `Africa/Casablanca`.
- « Séance à dater » se fie au cahier **synchronisé** : une date écrite hors ligne
  n’est pas encore connue du serveur. Une classe jamais synchronisée est ignorée.
- Lectures Firestore : environ 1 440 par jour, plus 200 par enseignant inscrit
  (50 000 gratuites par jour).

## Vérification sur les téléphones

| Téléphone | Vérification |
| --- | --- |
| iPhone/iPad iOS 16.4+ | Installer sur l’écran d’accueil, ouvrir depuis l’icône, activer, recevoir le test écran verrouillé. Vérifier Concentration. |
| Android / Chrome | Installer, activer, fermer l’application, envoyer un message depuis l’administration. Vérifier le petit badge transparent et l’ouverture du cahier. |
| Ordinateur | Chrome, Edge, Firefox ou Safari : même parcours, centre de notifications du système. |

## Références

- Web Push sur iOS/iPadOS : <https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/>
- Declarative Web Push (Safari) : <https://webkit.org/blog/16535/meet-declarative-web-push/>
- Vercel Cron, limites par offre : <https://vercel.com/docs/cron-jobs/usage-and-pricing>
- cron-job.org : <https://cron-job.org/faq/>
- QStash : <https://upstash.com/pricing/qstash>
- Cycle de vie des pages : <https://developer.chrome.com/docs/web-platform/page-lifecycle-api>
