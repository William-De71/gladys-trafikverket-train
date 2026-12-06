# Gladys Trafikverket Train

**English** · [Français](README.fr.md) · [Deutsch](README.de.md) · [Español](README.es.md)

[![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-blue.svg)](LICENSE)
[![Latest release](https://img.shields.io/github/v/release/William-De71/gladys-trafikverket-train?sort=semver)](https://github.com/William-De71/gladys-trafikverket-train/releases)
[![CI](https://img.shields.io/github/actions/workflow/status/William-De71/gladys-trafikverket-train/release.yml?branch=main&label=CI)](https://github.com/William-De71/gladys-trafikverket-train/actions/workflows/release.yml)
[![Gladys](https://img.shields.io/badge/Gladys-%E2%89%A5%205.3.0-2f6fb5)](https://gladysassistant.com)

![Trafikverket Train for Gladys Assistant](cover.jpg)

[Gladys Assistant](https://gladysassistant.com) external integration for the **Swedish trains**, through the open API of **Trafikverket** (the Swedish Transport Administration): the next trains of your stations in real time, with their delay, their platform and the cancelled ones, and the messages of the screens of your stations, with scenes and dashboard widgets. It reads the open API of Trafikverket (data under CC0) with your free personal key.

User documentation: [English](docs/en.md) · [Français](docs/fr.md) · [Deutsch](docs/de.md) · [Español](docs/es.md).

> Community integration, not affiliated with nor endorsed by Trafikverket. **Never tested with a real key so far**: written after the documented shapes of the API (pytrafikverket, the library of Home Assistant, and tagradar); please report what you see.

## Features

- **One device per followed station** (three in the form, up to 10 more with the **Add a station** button), typed by signature ("Cst", "G") or by name, and filtered by **train product or operator** ("Pendeltåg", "SJ") and **direction** (the destination or a station the train calls at): next train with its delay and platform, wait of the next two trains, delay of the next one.
- **The messages of each station** on its device: the texts of its screens, announcements and platform signs, in one line, and the number under way.
- **Real time**: the forecast time and the delay as Trafikverket gives them, the platform changes ("Spårändrat"), the cancelled trains.
- **6 scene triggers**, **2 scene actions** and **2 dashboard widgets** (below).
- One request per followed station, every minute by default (30 s to 5 min, every 10 min at night when no train is announced), messages every 5 minutes, always under a budget of 150 requests per 5 minutes; the stations of Trafikverket kept in `/data`.
- Configuration buttons: test the connection, find a station (with its signature), add / remove / list stations, diagnostic.
- Four languages everywhere: English, French, German, Spanish.

## How it works

![Architecture: Gladys talks to the integration container, which reads the open API of Trafikverket over the internet with your key (illustration)](docs/assets/architecture.svg)

```mermaid
flowchart LR
  G[Gladys Assistant] <-->|REST /api/integration/v1/* + WebSocket| I[gladys-trafikverket-train container]
  I -->|HTTPS POST, XML query, LOGIN key| A[api.trafikinfo.trafikverket.se/v2/data.json<br/>TrainStation, TrainAnnouncement, TrainStationMessage]
  I --- D[(/data<br/>stations, events seen)]
```

At start, the integration reads the advertised stations (`TrainStation`, schema 1.5) and resolves what you typed: "Cst", "Stockholm C" or "Stockholms central" is the station `Cst`. Then it reads the next departures of each followed station (`TrainAnnouncement`, schema 2.0, `ActivityType` "Avgang") on its own timer, one request per station, and keeps the trains of the chosen products and direction; every 5 minutes it reads the messages of each station (`TrainStationMessage`). Each reading is compared with the previous one to fire the scene triggers. Every request is one XML query posted to the API, every text in it escaped; the answer is JSON.

```mermaid
sequenceDiagram
  participant U as User
  participant G as Gladys
  participant I as Integration
  participant A as API of Trafikverket
  I->>A: stations (once a week)
  I->>G: discovered devices (stations)
  U->>G: creates "Trafikverket Stockholm C (Pendeltåg → Uppsala)"
  G->>I: device-created
  loop every minute (departures), 5 minutes (messages)
    I->>A: departures and messages of each followed station
    A-->>I: answers
    I->>G: states (next train, waits, delay, messages)
    I->>G: scene events (leaving soon, cancelled, delayed, platform, message…)
  end
  G->>I: widget-get / scene action
  I-->>G: content from the last reading (read again if older than 90 s)
```

### Transport

Cloud only (`"transports": ["cloud"]`): the catalog shows the cloud badge. The integration contacts `api.trafikinfo.trafikverket.se` with your key; only the followed stations are asked. The live stream (SSE) the API offers is not used. There is no local alternative, so there is no "prefer the local connection" button.

## Devices and features

| Device                   | Feature                      | Category / type              | Values                                                               |
| ------------------------ | ---------------------------- | ---------------------------- | -------------------------------------------------------------------- |
| Trafikverket \<station\> | Next train                   | `text` / `text`              | "SJ Regional 3529 → Karlstad C · 11 min (+8 min late) · platform 15" |
| Trafikverket \<station\> | Wait, wait for the following | `duration` / `integer`       | 0 … 180 min                                                          |
| Trafikverket \<station\> | Delay                        | `duration` / `integer`       | 0 … 180 min                                                          |
| Trafikverket \<station\> | Traffic                      | `text` / `text`              | "Information: Signalfel mellan Stockholm C och Uppsala C"            |
| Trafikverket \<station\> | Messages under way           | `counter-sensor` / `integer` | 0 … 20                                                               |

At night, without any train, the waits keep their last value (a 0 would announce a train now); the delay is published only when Trafikverket gives a forecast.

## Scene triggers, actions and widgets

![The two widgets: the departure board of Stockholm C and the messages of two stations (generated illustration, not a screenshot)](docs/assets/widgets.en.png)

**Scene triggers** (once per transition; the first reading is a reference and fires nothing):

- **Train leaving soon**: a train of a followed station leaves in 2, 5, 10, 15, 20 or 30 minutes, on its forecast. Filters: station, minutes.
- **Train cancelled**: a train of the next two hours at a followed station is cancelled. Filter: station.
- **Train delayed**: the delay of a train of the next two hours reaches 5, 10, 15 or 30 minutes. Filters: station, delay reached.
- **Platform changed**: a train of the next two hours leaves from another platform. Filter: station.
- **Message at a station**: a message of the screens, announcements or platform signs of a followed station is published. Filters: station, kind.
- **Message over**: it is over. Filters: station, kind.

**Scene actions**: **next trains** of a station (train, destination, wait, time, platform, delay, the following one, a sentence) and **messages of a station** (state, number, title, text, a sentence).

**Widgets**: **Trafikverket departures** (a followed station, several in one list, or any station typed in the settings) and **Trafikverket messages** (your stations, or the screens of every Swedish station).

Examples:

- When **the pendeltåg to Märsta leaves Stockholm C in 10 minutes** → light the hall lamp in green.
- When **your train is cancelled**, **15 minutes late** or **moved to another platform** → send `{{triggerEvent.data.summary}}` to your phone.
- Every weekday at 7:30 → **read the next trains** of your station and have the `summary` spoken by the kitchen speaker.

## Requirements

- Gladys Assistant **5.3.0** or later (widgets and scene triggers of external integrations, catalog keywords and countries of Gladys 5.3). Older instances cannot install the integration.
- A free personal key of the open API of Trafikverket: register on the [data portal of Trafikverket](https://data.trafikverket.se/) and copy your key.

## Installation

- **From the store** of Gladys (Integrations → External integrations), in one click, once indexed.
- **From the repository URL**: `https://github.com/William-De71/gladys-trafikverket-train`.
- **Developer mode**: build the image locally (`docker build -t gladys-trafikverket-train .`) and install it from Gladys.

## Configuration

| Field                    | Description                                                                      |
| ------------------------ | -------------------------------------------------------------------------------- |
| API key                  | Your personal key of the Trafikverket open API (secret).                         |
| Station (1 to 3)         | A signature ("Cst", "G") or a name ("Stockholm C", "Göteborg C").                |
| Train types or operators | "Pendeltåg", "SJ Snabbtåg", "SJ \| Mälartåg". Empty: every train.                |
| Direction                | Stations the train goes to or calls at: "Uppsala \| Märsta". Empty: every train. |
| Reading of the stations  | 30 s, 1 min (default), 2 min or 5 min.                                           |
| Language of the texts    | Device names, scene summaries and outputs.                                       |

Buttons: **Test the connection**, **Find a station** (name and signature of each station found), **Add a station**, **Remove a station**, **List the stations** (the stations beyond the three of the form, kept in the Gladys configuration) and **Diagnostic** (writes the stations, last trains, messages, errors and requests to the Logs tab, never the key).

## Usage

1. Enter your API key and one to three stations — more with **Add a station** — (with their train types and direction if you wish), then save.
2. In the **Discover** tab, create the "Trafikverket …" devices.
3. Add the **Trafikverket departures** and **Trafikverket messages** widgets to a dashboard, and build scenes with the triggers above.

## Development

```bash
npm install
npm test                       # node --test, never touches the network
npm run lint && npm run format:check
npx github:GladysAssistant/integration-store . --skip-image-check
scripts/build-cover.sh         # cover.jpg from docs/assets/cover.svg
docs/illustrations/render.sh   # docs/assets/widgets.<lang>.png
node .github/scripts/release.mjs next
```

Locally, the SDK reads `GLADYS_HOST_API_URL`, `GLADYS_INTEGRATION_TOKEN` and `GLADYS_INTEGRATION_SELECTOR`; `TRAFIKVERKET_API_URL` points the integration to another endpoint (a mock); `DEBUG=gladys-integration-sdk` shows the SDK logs and checks every widget content. The tests use made-up answers written after the documented shapes of the API (`test/fixtures/`): the integration was never run against a real key. The rules of the project are in [CLAUDE.md](CLAUDE.md).

## Release process

![Release pipeline (illustration)](docs/assets/release-pipeline.svg)

Every merge on `main` runs the CI, then computes the version from the [Conventional Commits](https://www.conventionalcommits.org/) since the last tag: `feat` → minor, `fix` / `perf` → patch, `!` or `BREAKING CHANGE` → major (a minor below 1.0.0); `docs`, `chore`, `ci`, `test`, `style`, `refactor`, `build` alone publish nothing. The changelog section is generated, the tag pushed, the multi-architecture image built, then `main` receives the release commit, the GitHub Release is created and a last job checks the public image, the store validator and the topic.

- The pull request title becomes the squash commit, then the changelog line: write it in English, for the user (`pr-title.yml` checks it). Never edit `CHANGELOG.md` by hand.
- 1.0.0 is a decision: Actions → Release → Run workflow with `release-as: 1.0.0`. `dry-run` shows the version and the notes without publishing.
- **Protected branch**: rulesets require a pull request on `main` and lock the `v*` tags; only the maintainer and deploy keys get through. The release pushes with the deploy key of the `release` environment (secret `RELEASE_DEPLOY_KEY`, `main` only): a run from another branch never gets it. `build.yml` and `github-release.yml` do not start on a tag: the release calls them, or run them by hand (Actions → Run workflow, with `version` for the image) to finish a release.
- After the first release, make the `ghcr.io` package public (Package settings → Change visibility), or Gladys cannot pull it.

## Troubleshooting

See [docs/en.md](docs/en.md#troubleshooting). Report issues with the versions of Gladys and of the integration, the station concerned, and the lines of the **Diagnostic** button.

## Contributing

Issues and pull requests are welcome. Run `npm run format:check && npm run lint && npm test` before opening a pull request, and keep every external id and stored key unchanged (see [CLAUDE.md](CLAUDE.md)).

## Security

See [SECURITY.md](SECURITY.md): report vulnerabilities privately. The API key is stored as a secret by Gladys, sent only to the API of Trafikverket (inside the XML query) and never written to the logs; the integration runs read-only, as a non-root user, in its container.

## Screenshots to come

The images above are illustrations, not screenshots. Real screenshots will go in `docs/assets/screenshots/` (PNG, 1280 × 800): `configuration.png`, `discovery.png`, `device.png`, `scene.png`.

## License

[Apache License 2.0](LICENSE) — see also [NOTICE](NOTICE). The stations, departures and messages come from the open API of Trafikverket, published under CC0 and read with your own key: the widgets show the source and the time of each reading. Thanks to the Gladys documentation and SDK, to Trafikverket for its open data, and to pytrafikverket and tagradar (MIT) for documenting the queries.
