# Carte des routes

Vue d’ensemble des routes client, administration, API serverless, fichiers statiques et serveur local. Ce document est vérifié automatiquement par `tests/api/test-routes-map.ts`.

## Application enseignant

Point d’entrée : `index.html`, adresses `#` résolues par `src/app/navigation/appRoutes.ts`.

| Adresse | Écran |
| --- | --- |
| `#/` | Tableau de bord des classes |
| `#/classe/:id` | Cahier de textes de la classe (éditeur) |
| `#/parametres` | Réglages |
| `#/aide` | Guide |
| Adresse inconnue ou retirée | Tableau de bord (`#/`) |

## Console d’administration

Point d’entrée : `/admin` → `admin.html` (réécriture `vercel.json`), adresses `#` résolues par `src/admin/route.ts`.

| Adresse | Écran |
| --- | --- |
| `#/` | Vue d’ensemble (`overview`) |
| `#/enseignant/:tel` | Fiche d’un enseignant (`teacher`) |
| `#/vacances` | Calendrier des congés (`calendar`) |
| `#/horaires[/:tel]` | Horloge de l’emploi du temps (`timetableClock`) |
| `#/controle-continu[/:tel]` | Politique de contrôle continu (`evaluationPolicy`) |
| `#/bulletin` | Bulletin officiel (`bulletin`) |
| `#/journal` | Journal d’audit (`journal`) |
| (session absente) | Écran de connexion (`locked`) |

## API serverless (`api/*.ts`)

Toutes les réponses `/api/*` sont servies en `Cache-Control: no-store` (sauf `/api/calendar` et `/api/official-events` qui peuvent mettre en cache 60 s côté HTTP).

| Point d’entrée | Méthodes et actions |
| --- | --- |
| `/api/auth` | **GET** `me`, `config` · **POST** `register`, `login`, `google`, `googleNative`, `resetPassword`, `logout`, `completeWelcome` |
| `/api/sync` | **GET** pull (`scope=capabilities`, `scope=revision`, `scope=timetableClock`, ou `classId`) · **POST** push (propriétaire vérifié par `x-workspace-owner`) |
| `/api/messages` | **GET** liste (`wait`, `since`) · **POST** `send`, `acknowledge`, `whatsapp-contact` (durée max 30 s) |
| `/api/notify` | **POST** `config`, `subscribe`, `unsubscribe`, `status`, `test` (alias rétrocompatibles conservés : `webConfig`, `webSubscribe`, `nativeSubscribe`, `webUnsubscribe`, `nativeUnsubscribe`, `webStatus`, `nativeStatus`, `webTest`, `nativeTest`) |
| `/api/calendar` | **GET** calendrier des congés |
| `/api/official-events` | **GET** échéances officielles |
| `/api/admin` | **POST** session : `login`, `logout` |
| `/api/admin` | **POST** écritures (limite de débit + journal d’audit) : `blockTeacher`, `deleteTeacher`, `notifyTeacher`, `saveCalendar`, `saveTimetableClock`, `saveEvaluationPolicy`, `saveOfficialEvents`, `saveAssessmentDate`, `saveClassRoster`, `upsertTeacherClass`, `deleteTeacherClass`, `importClassLessons` |
| `/api/admin` | **GET** lectures : `overview`, `audit`, `teacher`, `messages`, `calendar`, `timetableClock`, `evaluationPolicy`, `officialEvents`, `lessons` |

## Fichiers statiques (`public/`)

| Fichier ou dossier | Contenu |
| --- | --- |
| `sw.js` | Service worker (`Cache-Control: no-cache`) |
| `manifest*.webmanifest` | Manifestes de la PWA |
| `contenus/` | Contenus prédéfinis par cycle et matière |
| `bulletins_json_*` | Bulletins officiels |
| `vacances-jourferie.json`, `official-*.json`, `assessment-rules.json`, `planning-devoirs.json` | Référentiels scolaires et d’évaluation |
| `fonts/`, `icons/`, `guide/` | Polices, icônes et illustrations du guide |

## Serveur de développement et aperçus

- `server/index.ts` : serveur Vite local sur le port 3000.
- `server/dev/mockApi.ts` : simulation locale de `/api/auth`, `/api/sync`, `/api/calendar`, `/api/official-events` et `/api/messages`.
- `/scripts/preview/index.html?screen=<ecran>&lang=fr|ar` : application d’aperçu unifiée (développement uniquement, exclue du build).
