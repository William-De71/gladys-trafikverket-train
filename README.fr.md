# Gladys Trafikverket Train

[English](README.md) · **Français** · [Deutsch](README.de.md) · [Español](README.es.md)

[![Licence : Apache-2.0](https://img.shields.io/badge/licence-Apache--2.0-blue.svg)](LICENSE)
[![Dernière version](https://img.shields.io/github/v/release/William-De71/gladys-trafikverket-train?sort=semver)](https://github.com/William-De71/gladys-trafikverket-train/releases)
[![CI](https://img.shields.io/github/actions/workflow/status/William-De71/gladys-trafikverket-train/release.yml?branch=main&label=CI)](https://github.com/William-De71/gladys-trafikverket-train/actions/workflows/release.yml)
[![Gladys](https://img.shields.io/badge/Gladys-%E2%89%A5%205.3.0-2f6fb5)](https://gladysassistant.com)

![Trafikverket Train pour Gladys Assistant](cover.jpg)

Intégration externe de [Gladys Assistant](https://gladysassistant.com) pour les **trains suédois**, par l’API ouverte de **Trafikverket** (l’administration suédoise des transports) : les prochains trains de vos gares en temps réel, avec leur retard, leur voie et les trains supprimés, et les messages des écrans de vos gares, avec scènes et widgets de tableau de bord. Elle lit l’API ouverte de Trafikverket (données sous CC0) avec votre clé personnelle gratuite.

Documentation utilisateur : [English](docs/en.md) · [Français](docs/fr.md) · [Deutsch](docs/de.md) · [Español](docs/es.md).

> Intégration communautaire, ni affiliée à Trafikverket ni approuvée par lui. **Jamais testée avec une vraie clé pour l’instant** : écrite d’après les formats documentés de l’API (pytrafikverket, la bibliothèque de Home Assistant, et tagradar) ; dites-nous ce que vous voyez.

## Fonctionnalités

- **Un appareil par gare suivie** (trois dans le formulaire, jusqu’à 10 de plus avec le bouton **Ajouter une gare**), saisie par signature (« Cst », « G ») ou par nom, et filtrée par **produit ou opérateur** (« Pendeltåg », « SJ ») et **direction** (la destination ou une gare où le train s’arrête) : prochain train avec son retard et sa voie, attente des deux prochains trains, retard du prochain.
- **Les messages de chaque gare** sur son appareil : les textes de ses écrans, annonces sonores et panneaux de quai, en une ligne, et leur nombre en cours.
- **Temps réel** : l’heure prévue et le retard tels que Trafikverket les donne, les changements de voie (« Spårändrat »), les trains supprimés.
- **6 déclencheurs de scène**, **2 actions de scène** et **2 widgets** (ci-dessous).
- Une requête par gare suivie, toutes les minutes par défaut (30 s à 5 min, toutes les 10 min la nuit quand aucun train n’est annoncé), messages toutes les 5 minutes, toujours sous un budget de 150 requêtes par 5 minutes ; les gares de Trafikverket gardées dans `/data`.
- Boutons de configuration : tester la connexion, chercher une gare (avec sa signature), ajouter / retirer / lister des gares, diagnostic.
- Quatre langues partout : anglais, français, allemand, espagnol.

## Fonctionnement

![Architecture : Gladys parle au conteneur de l’intégration, qui lit l’API ouverte de Trafikverket par Internet avec votre clé (illustration)](docs/assets/architecture.svg)

```mermaid
flowchart LR
  G[Gladys Assistant] <-->|REST /api/integration/v1/* + WebSocket| I[conteneur gladys-trafikverket-train]
  I -->|HTTPS POST, requête XML, clé LOGIN| A[api.trafikinfo.trafikverket.se/v2/data.json<br/>TrainStation, TrainAnnouncement, TrainStationMessage]
  I --- D[(/data<br/>gares, évènements vus)]
```

Au démarrage, l’intégration lit les gares annoncées (`TrainStation`, schéma 1.5) et résout ce que vous avez saisi : « Cst », « Stockholm C » ou « Stockholms central » désignent la gare `Cst`. Puis elle lit les prochains départs de chaque gare suivie (`TrainAnnouncement`, schéma 2.0, `ActivityType` « Avgang ») à son propre rythme, une requête par gare, et garde les trains des produits et de la direction choisis ; toutes les 5 minutes, elle lit les messages de chaque gare (`TrainStationMessage`). Chaque lecture est comparée à la précédente pour déclencher les scènes. Chaque requête est une requête XML envoyée à l’API, chaque texte échappé ; la réponse est en JSON.

```mermaid
sequenceDiagram
  participant U as Utilisateur
  participant G as Gladys
  participant I as Intégration
  participant A as API de Trafikverket
  I->>A: gares (une fois par semaine)
  I->>G: appareils découverts (gares)
  U->>G: crée « Trafikverket Stockholm C (Pendeltåg → Uppsala) »
  G->>I: device-created
  loop toutes les minutes (départs), 5 minutes (messages)
    I->>A: départs et messages de chaque gare suivie
    A-->>I: réponses
    I->>G: états (prochain train, attentes, retard, messages)
    I->>G: évènements de scène (départ bientôt, supprimé, retard, voie, message…)
  end
  G->>I: widget-get / action de scène
  I-->>G: contenu de la dernière lecture (relue si elle a plus de 90 s)
```

### Transport

Cloud uniquement (`"transports": ["cloud"]`) : le catalogue affiche le badge cloud. L’intégration contacte `api.trafikinfo.trafikverket.se` avec votre clé ; seules les gares suivies sont demandées. Le flux en direct (SSE) proposé par l’API n’est pas utilisé. Il n’existe pas d’accès local, donc pas de bouton « Préférer la connexion locale ».

## Appareils et fonctionnalités

| Appareil              | Fonctionnalité              | Catégorie / type             | Valeurs                                                                 |
| --------------------- | --------------------------- | ---------------------------- | ----------------------------------------------------------------------- |
| Trafikverket \<gare\> | Prochain train              | `text` / `text`              | « SJ Regional 3529 → Karlstad C · 11 min (+8 min de retard) · voie 15 » |
| Trafikverket \<gare\> | Attente, attente du suivant | `duration` / `integer`       | 0 … 180 min                                                             |
| Trafikverket \<gare\> | Retard                      | `duration` / `integer`       | 0 … 180 min                                                             |
| Trafikverket \<gare\> | Trafic                      | `text` / `text`              | « Information : Signalfel mellan Stockholm C och Uppsala C »            |
| Trafikverket \<gare\> | Messages en cours           | `counter-sensor` / `integer` | 0 … 20                                                                  |

La nuit, sans aucun train, les attentes gardent leur dernière valeur (un 0 annoncerait un train tout de suite) ; le retard n’est publié que quand Trafikverket donne une heure prévue.

## Déclencheurs, actions de scène et widgets

![Les deux widgets : le tableau des départs de Stockholm C et les messages de deux gares (illustration générée, pas une capture d’écran)](docs/assets/widgets.fr.png)

**Déclencheurs de scène** (une fois par transition ; la première lecture sert de référence et ne déclenche rien) :

- **Train bientôt au départ** : un train d’une gare suivie part dans 2, 5, 10, 15, 20 ou 30 minutes, d’après son heure prévue. Filtres : gare, minutes.
- **Train supprimé** : un train des deux prochaines heures d’une gare suivie est supprimé. Filtre : gare.
- **Train en retard** : le retard d’un train des deux prochaines heures atteint 5, 10, 15 ou 30 minutes. Filtres : gare, retard atteint.
- **Changement de voie** : un train des deux prochaines heures part d’une autre voie. Filtre : gare.
- **Message en gare** : un message des écrans, annonces ou panneaux de quai d’une gare suivie est publié. Filtres : gare, type.
- **Message terminé** : il est terminé. Filtres : gare, type.

**Actions de scène** : **prochains trains** d’une gare (train, destination, attente, heure, voie, retard, le suivant, une phrase) et **messages d’une gare** (état, nombre, titre, texte, une phrase).

**Widgets** : **Départs Trafikverket** (une gare suivie, plusieurs dans une même liste, ou n’importe quelle gare saisie dans les réglages) et **Messages Trafikverket** (vos gares, ou les écrans de toutes les gares suédoises).

Exemples :

- Quand **le pendeltåg pour Märsta part de Stockholm C dans 10 minutes** → allumer la lampe de l’entrée en vert.
- Quand **votre train est supprimé**, **a 15 minutes de retard** ou **change de voie** → envoyer `{{triggerEvent.data.summary}}` sur votre téléphone.
- Chaque jour de semaine à 7 h 30 → **lire les prochains trains** de votre gare et faire dire le `summary` par l’enceinte de la cuisine.

## Prérequis

- Gladys Assistant **5.3.0** ou plus récent (widgets et déclencheurs de scène des intégrations externes, mots-clés et pays du catalogue de Gladys 5.3). Les instances plus anciennes ne peuvent pas installer l’intégration.
- Une clé personnelle gratuite de l’API ouverte de Trafikverket : inscrivez-vous sur le [portail de données de Trafikverket](https://data.trafikverket.se/) et copiez votre clé.

## Installation

- **Depuis le store** de Gladys (Intégrations → Intégrations externes), en un clic, une fois indexée.
- **Depuis l’URL du dépôt** : `https://github.com/William-De71/gladys-trafikverket-train`.
- **Mode développeur** : construisez l’image en local (`docker build -t gladys-trafikverket-train .`) et installez-la depuis Gladys.

## Configuration

| Champ             | Description                                                                             |
| ----------------- | --------------------------------------------------------------------------------------- |
| Clé d’API         | Votre clé personnelle de l’API ouverte de Trafikverket (secrète).                       |
| Gare (1 à 3)      | Une signature (« Cst », « G ») ou un nom (« Stockholm C », « Göteborg C »).             |
| Types de train    | « Pendeltåg », « SJ Snabbtåg », « SJ \| Mälartåg ». Vide : tous les trains.             |
| Direction         | Gares où va le train ou où il s’arrête : « Uppsala \| Märsta ». Vide : tous les trains. |
| Lecture des gares | 30 s, 1 min (par défaut), 2 min ou 5 min.                                               |
| Langue des textes | Noms des appareils, résumés et sorties des scènes.                                      |

Boutons : **Tester la connexion**, **Chercher une gare** (nom et signature de chaque gare trouvée), **Ajouter une gare**, **Retirer une gare**, **Lister les gares** (les gares au-delà des trois du formulaire, gardées dans la configuration de Gladys) et **Diagnostic** (écrit les gares, les derniers trains, les messages, les erreurs et les requêtes dans l’onglet Journaux, jamais la clé).

## Utilisation

1. Saisissez votre clé d’API et une à trois gares — davantage avec **Ajouter une gare** — (avec leurs types de train et leur direction si vous le souhaitez), puis enregistrez.
2. Dans l’onglet **Découvrir**, créez les appareils « Trafikverket … ».
3. Ajoutez les widgets **Départs Trafikverket** et **Messages Trafikverket** à un tableau de bord, et créez des scènes avec les déclencheurs ci-dessus.

## Développement

```bash
npm install
npm test                       # node --test, ne touche jamais au réseau
npm run lint && npm run format:check
npx github:GladysAssistant/integration-store . --skip-image-check
scripts/build-cover.sh         # cover.jpg depuis docs/assets/cover.svg
docs/illustrations/render.sh   # docs/assets/widgets.<lang>.png
node .github/scripts/release.mjs next
```

En local, le SDK lit `GLADYS_HOST_API_URL`, `GLADYS_INTEGRATION_TOKEN` et `GLADYS_INTEGRATION_SELECTOR` ; `TRAFIKVERKET_API_URL` dirige l’intégration vers une autre adresse (un simulateur) ; `DEBUG=gladys-integration-sdk` affiche les journaux du SDK et vérifie chaque contenu de widget. Les tests utilisent des réponses inventées d’après les formats documentés de l’API (`test/fixtures/`) : l’intégration n’a jamais tourné avec une vraie clé. Les règles du projet sont dans [CLAUDE.md](CLAUDE.md).

## Processus de publication

![Chaîne de publication (illustration)](docs/assets/release-pipeline.svg)

Chaque fusion sur `main` lance la CI, puis calcule la version d’après les [Conventional Commits](https://www.conventionalcommits.org/) depuis le dernier tag : `feat` → mineure, `fix` / `perf` → correctif, `!` ou `BREAKING CHANGE` → majeure (une mineure avant 1.0.0) ; `docs`, `chore`, `ci`, `test`, `style`, `refactor`, `build` seuls ne publient rien. La section du changelog est générée, le tag poussé, l’image multi-architecture construite, puis `main` reçoit le commit de publication, la GitHub Release est créée et un dernier job vérifie l’image publique, le validateur du store et le topic.

- Le titre de la pull request devient le commit squash, puis la ligne du changelog : écrivez-le en anglais, pour l’utilisateur (`pr-title.yml` le vérifie). Ne modifiez jamais `CHANGELOG.md` à la main.
- La 1.0.0 est une décision : Actions → Release → Run workflow avec `release-as: 1.0.0`. `dry-run` montre la version et les notes sans rien publier.
- **Branche protégée** : des rulesets imposent une pull request sur `main` et verrouillent les tags `v*` ; seuls le mainteneur et les deploy keys passent. La release pousse avec la deploy key de l’environnement `release` (secret `RELEASE_DEPLOY_KEY`, `main` seulement) : un run lancé depuis une autre branche ne l’obtient jamais. `build.yml` et `github-release.yml` ne démarrent pas sur un tag : la release les appelle, ou lancez-les à la main (Actions → Run workflow, avec `version` pour l’image) pour terminer une release.
- Après la première publication, rendez le paquet `ghcr.io` public (Package settings → Change visibility), sinon Gladys ne peut pas le télécharger.

## Dépannage

Voir [docs/fr.md](docs/fr.md#dépannage). Signalez un problème avec les versions de Gladys et de l’intégration, la gare concernée et les lignes du bouton **Diagnostic**.

## Contribuer

Les issues et pull requests sont les bienvenues. Lancez `npm run format:check && npm run lint && npm test` avant d’ouvrir une pull request, et ne changez aucun identifiant externe ni aucune clé stockée (voir [CLAUDE.md](CLAUDE.md)).

## Sécurité

Voir [SECURITY.md](SECURITY.md) : signalez les failles en privé. La clé d’API est gardée comme secret par Gladys, envoyée uniquement à l’API de Trafikverket (dans la requête XML) et jamais écrite dans les journaux ; l’intégration tourne en lecture seule, sans être root, dans son conteneur.

## Captures à venir

Les images ci-dessus sont des illustrations, pas des captures d’écran. Les vraies captures iront dans `docs/assets/screenshots/` (PNG, 1280 × 800) : `configuration.png`, `discovery.png`, `device.png`, `scene.png`.

## Licence

[Apache License 2.0](LICENSE) — voir aussi [NOTICE](NOTICE). Les gares, départs et messages viennent de l’API ouverte de Trafikverket, publiée sous CC0 et lue avec votre propre clé : les widgets indiquent la source et l’heure de chaque lecture. Merci à la documentation et au SDK de Gladys, à Trafikverket pour ses données ouvertes, et à pytrafikverket et tagradar (MIT) pour la documentation des requêtes.
