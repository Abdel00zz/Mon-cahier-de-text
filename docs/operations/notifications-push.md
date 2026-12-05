# Notifications — exploitation

## Modèle actuel

| Couche | Déclencheur | Application fermée ? | Autorité |
| --- | --- | --- | --- |
| Rappel local de séance | `useSessionAlerts` + service worker | Non : tant que la page vit | appareil courant |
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
- TTL 24 h (5 min pour un test), urgence haute, `Topic` `cahier-inbox` : un
  nouveau message remplace celui en attente.
- Réponse 404/410 du service de push : l’appareil est retiré du registre.

## Rappels application fermée (à venir)

Les rappels de séance sont calculés sur l’appareil. Pour qu’ils arrivent page
fermée, il faut un planificateur serveur qui pousse un Web Push à l’heure dite :
file différée (Upstash QStash, `notBefore`) ou tâche planifiée Vercel. Ce n’est
pas en place.

## Vérification sur les téléphones

| Téléphone | Vérification |
| --- | --- |
| iPhone/iPad iOS 16.4+ | Installer sur l’écran d’accueil, ouvrir depuis l’icône, activer, recevoir le test écran verrouillé. Vérifier Concentration. |
| Android / Chrome | Installer, activer, fermer l’application, envoyer un message depuis l’administration. Vérifier le petit badge transparent et l’ouverture du cahier. |
| Ordinateur | Chrome, Edge, Firefox ou Safari : même parcours, centre de notifications du système. |

## Références

- Web Push sur iOS/iPadOS : <https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/>
- Declarative Web Push (Safari) : <https://webkit.org/blog/16535/meet-declarative-web-push/>
- Envoi différé QStash : <https://upstash.com/docs/qstash/features/delay>
- Cycle de vie des pages : <https://developer.chrome.com/docs/web-platform/page-lifecycle-api>
