# CLAUDE.md

Project rules for coding assistants (Claude Code reads this file) and for human
contributors.

## What this is

A Gladys Assistant **external integration** for the Swedish trains, through
the open API of Trafikverket (the Swedish Transport Administration): a Node.js
service (Node 22+, ESM, no build step) that runs in its own sandboxed Docker
container and talks to Gladys through
[`@gladysassistant/integration-sdk`](https://github.com/GladysAssistant/integration-sdk-js),
its only runtime dependency. It posts XML queries to
`https://api.trafikinfo.trafikverket.se/v2/data.json` (a free personal key in
the `LOGIN` element, data under CC0, JSON answers): the next departures of the
followed stations in real time (TrainAnnouncement 2.0, rail.trafficinfo) —
three in the form, up to 10 more added with the "Add a station" button —, the
messages of their screens (TrainStationMessage 1), and the advertised
stations (TrainStation 1.5, rail.infrastructure, kept in /data).
Transport: cloud only. **Never run against a real key so far**: the queries
and the fixtures follow pytrafikverket 2.0.0 and tagradar (both MIT); the data
portal data.trafikverket.se is a JavaScript application no fetcher reads.

## Commands

```bash
npm install
npm test                                  # node --test, the built-in runner
node --test test/widgets.test.js          # one file
DEBUG=gladys-integration-sdk npm test     # with the SDK debug logs
npm run lint                              # ESLint
npm run format:check                      # Prettier, as the CI runs it
npm run format                            # Prettier, fix in place
npx github:GladysAssistant/integration-store . --skip-image-check   # store checks
scripts/build-cover.sh                    # cover.jpg from docs/assets/cover.svg
docs/illustrations/render.sh              # docs/assets/widgets.<lang>.png
node .github/scripts/release.mjs next     # the version the next release would get
```

## Architecture

```
index.js                SDK wiring only (new GladysIntegration + createApp)
src/app.js              every handler, registered before connect(); the timers
src/trafikverket-api.js HTTP client of the API: XML queries (escaped), JSON answers, errors, request budget
src/stations.js         the stations in /data, typed signatures and names -> stations
src/departures.js       TrainAnnouncement -> passages (delay, platform, cancelled, product, destination, via)
src/disruptions.js      TrainStationMessage -> messages (one per text) -> the state of a station
src/events.js           scene trigger transitions, payloads, scene action outputs
src/device.js           the station devices and their states
src/widgets.js          departures and disruptions dashboard widgets
src/store.js            /data/trafikverket-train.json: stations, `seen`
src/time.js             times of day in the timezone of the instance (TZ)
src/config.js           configuration (key, three stations + `added_stations`, interval, language)
src/i18n.js             runtime texts, en / fr / de / es
gladys-assistant-integration.json   manifest
docs/{en,fr,de,es}.md   user documentation, re-hosted by the store
docs/illustrations/     generated widget images (render.sh, gen.mjs, render.js)
test/fixtures/          MADE-UP answers of the API, after the documented shapes
.github/scripts/release.mjs         version, changelog, bump (tested in test/)
```

## Rules

- **External ids are forever**, and so is every key users store: device and
  feature external ids (`station:c-<signature>_t-<types>_to-<direction>`,
  e.g. `station:c-cst_t-pendeltag_to-uppsala`: the signature of Trafikverket
  in lower case with å ä ö spelled aa ae oe — "Söc" -> `soec` —, never a
  public label that could change), feature `category` / `type` / `unit` / `min` /
  `max` / `step`, the keys of `config_schema`, `actions`, the widgets and
  their settings, scene triggers (fields, options, variables) and scene
  actions (fields, outputs), and the internal config keys `added_stations`
  (`[{ station, type, direction }]`, the station stored as its signature) and
  `last_language`. `test/structure.test.js` compares them to
  `test/fixtures/discovery.baseline.json`: never update the baseline to make a
  test pass without a documented migration.
- **Category / type pairs.** The next train and the traffic are `text` /
  `text`, the waits and the delay `duration` / `integer` in minutes (0-180),
  the count of messages `counter-sensor` / `integer` (0-20). The keys keep
  the words of the base they were copied from (`disruptions`,
  `disruption_started`, `get_station_disruptions`): Trafikverket calls them
  messages, the labels say so. Without a
  train the waits are not published (a 0 would announce a train now); without
  real time the delay is not published.
- **`should_poll` stays false**: the integration reads on its own timer —
  each followed station in ONE request every `interval` (30 s to 5 min, 1 min
  by default; 10 min while no station announces a train in the next half
  hour), one station after the other, devices of one station sharing the
  request; the messages of each station every 5 min; the stations weekly.
  The live stream (SSE) of the API is not used.
  A widget or a scene action reuses a reading of less than 90 s.
- **Quota.** Trafikverket publishes none: the client refuses beyond its own
  `REQUEST_BUDGET` (150 per 5 minutes) and pauses after a 429 (Retry-After).
  Keep the number of stations bounded (`MAX_ADDED_STATIONS`).
- **The key.** A `secret` field, sent only in the `LOGIN` element of the XML
  body; never logged (the diagnostic says "set (32 characters)"). A 401 /
  403, or an error whose SOURCE is "Security", is `auth`: the status says so
  and nothing retries in a loop. An ERROR inside a 200 answer is `invalid`.
- **XML.** Every text entering a query goes through `xml()` (escaped, control
  characters dropped): a station typed by a user never changes the query.
- **Times.** Trafikverket dates carry their offset
  ("2026-12-07T09:24:00.000+01:00", `ModifiedTime` in UTC "…Z"): read them
  with `parseTrvDate()`, which refuses a time without a zone. The delay is
  the gap between `TimeAtLocation` (or `EstimatedTimeAtLocation`) and
  `AdvertisedTimeAtLocation`: Trafikverket gives no other. Never invent a
  delay.
- **Platforms.** `TrackAtLocation` is the platform in use; there is no
  planned one. A change is told by a deviation ("Spårändrat") or seen
  between two readings: shown ("platform 15 (changed)") and fired once per
  new platform (the previous one unknown when only the deviation tells).
- **Departures asked.** `ActivityType` "Avgang" at the signature, passenger
  stops only (`Advertised` true, or the operators of
  `UNADVERTISED_PASSENGER_OPERATORS`: the Arlanda Express), advertised from
  two hours ago to six hours ahead, trains already gone (`TimeAtLocation`
  set) left out, `Deleted` objects dropped. Destinations and via stations are
  signatures (`ToLocation`, `ViaToLocation`): the station list names them.
- **Messages.** TrainStationMessage of the station (MediaType Monitor,
  Utrop, Plattformsskylt), not over; the same text on several media or
  stations is kept once, the screen first. No severity: a message under way
  is `info`, never more. The "every station" widget asks the Monitor
  messages of the whole country (200 at most).
- **Events once.** `seen` (in /data) remembers the reminders fired, the
  trains watched (cancelled, delay mark, platform) and the disruptions under
  way per station. The first reading of a station is a baseline: nothing
  fires. A scene action or a widget never fires an event.
- **Source.** Keep "Trafikverket" and the time of the reading visible in the widgets,
  and the credit in the README, the docs and NOTICE.
- **The container rootfs is read-only.** Write only under `/data`.
- **Four languages.** Every user-facing text (manifest, runtime messages in
  `src/i18n.js`, `docs/*.md`, README) exists in English, French, German and
  Spanish. `test/i18n.test.js` checks it. Station names, destinations,
  products, deviations and messages stay in Swedish, as Trafikverket writes
  them.
- **Widget images.** After any change to the content of a widget, run
  `docs/illustrations/render.sh` again and look at the four PNG files.
- **Versions belong to the Release workflow**: never edit `version` in
  `package.json`, the lockfile or the manifest, nor the `docker_image` tag.
  The version stays below 1.0.0 until the maintainer runs the Release workflow
  with `release-as: 1.0.0`.
- **Changelog.** Never edit CHANGELOG.md by hand, it is generated at the
  release. Write the PR title as the line the user will read.
- **Commits and PR titles** follow Conventional Commits, in English: `feat` ->
  minor, `fix` / `perf` -> patch, `!` or `BREAKING CHANGE:` -> major (minor
  below 1.0.0); `docs`, `chore`, `ci`, `test`, `style`, `refactor`, `build`
  release nothing.
- **Manifest.** Texts are objects `{ "en", "fr", "de", "es" }`; the catalog
  `description` holds 10 to 100 characters per language; the file stays under
  100 KB. `gladys_version` is `>=5.3.0` (widgets, scene triggers, catalog
  `keywords` and `countries`). Transport: `["cloud"]`. No permission; one
  secret (`api_key`).
- **Forum drafts** (`.github/forum-*.md`) are never committed.
- **Style.** Prettier formats, ESLint catches mistakes. Comments explain why,
  in English. Tests never touch the network (the fake API of
  `test/helpers/fixtures.js`).
