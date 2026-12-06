# Gladys Trafikverket Train

[English](README.md) · [Français](README.fr.md) · **Deutsch** · [Español](README.es.md)

[![Lizenz: Apache-2.0](https://img.shields.io/badge/Lizenz-Apache--2.0-blue.svg)](LICENSE)
[![Neueste Version](https://img.shields.io/github/v/release/William-De71/gladys-trafikverket-train?sort=semver)](https://github.com/William-De71/gladys-trafikverket-train/releases)
[![CI](https://img.shields.io/github/actions/workflow/status/William-De71/gladys-trafikverket-train/release.yml?branch=main&label=CI)](https://github.com/William-De71/gladys-trafikverket-train/actions/workflows/release.yml)
[![Gladys](https://img.shields.io/badge/Gladys-%E2%89%A5%205.3.0-2f6fb5)](https://gladysassistant.com)

![Trafikverket Train für Gladys Assistant](cover.jpg)

Externe Integration für [Gladys Assistant](https://gladysassistant.com) für die **schwedischen Züge** über die offene API von **Trafikverket** (der schwedischen Verkehrsbehörde): die nächsten Züge deiner Bahnhöfe in Echtzeit, mit Verspätung, Gleis und ausgefallenen Zügen, sowie die Meldungen der Anzeigen deiner Bahnhöfe, mit Szenen und Dashboard-Widgets. Sie liest die offene API von Trafikverket (Daten unter CC0) mit deinem kostenlosen persönlichen Schlüssel.

Benutzerdokumentation: [English](docs/en.md) · [Français](docs/fr.md) · [Deutsch](docs/de.md) · [Español](docs/es.md).

> Community-Integration, weder mit Trafikverket verbunden noch von ihm unterstützt. **Bisher nie mit einem echten Schlüssel getestet**: geschrieben nach den dokumentierten Formaten der API (pytrafikverket, der Bibliothek von Home Assistant, und tagradar); bitte melde, was du siehst.

## Funktionen

- **Ein Gerät pro verfolgtem Bahnhof** (drei im Formular, bis zu 10 weitere mit der Schaltfläche **Bahnhof hinzufügen**), per Signatur („Cst“, „G“) oder Name eingegeben und nach **Produkt oder Betreiber** („Pendeltåg“, „SJ“) und **Richtung** (Ziel oder ein Bahnhof, an dem der Zug hält) gefiltert: nächster Zug mit Verspätung und Gleis, Wartezeit der nächsten zwei Züge, Verspätung des nächsten.
- **Die Meldungen jedes Bahnhofs** auf seinem Gerät: die Texte seiner Anzeigen, Durchsagen und Bahnsteiganzeigen in einer Zeile und ihre laufende Anzahl.
- **Echtzeit**: prognostizierte Zeit und Verspätung, wie Trafikverket sie liefert, Gleiswechsel („Spårändrat“), ausgefallene Züge.
- **6 Szenen-Auslöser**, **2 Szenen-Aktionen** und **2 Dashboard-Widgets** (siehe unten).
- Eine Anfrage pro verfolgtem Bahnhof, standardmäßig jede Minute (30 s bis 5 min, nachts alle 10 min, wenn kein Zug angekündigt ist), Meldungen alle 5 Minuten, immer unter einem Budget von 150 Anfragen pro 5 Minuten; die Bahnhöfe von Trafikverket werden in `/data` gespeichert.
- Konfigurationsschaltflächen: Verbindung testen, Bahnhof suchen (mit Signatur), Bahnhöfe hinzufügen / entfernen / auflisten, Diagnose.
- Vier Sprachen überall: Englisch, Französisch, Deutsch, Spanisch.

## Funktionsweise

![Architektur: Gladys spricht mit dem Container der Integration, der die offene API von Trafikverket über das Internet mit deinem Schlüssel liest (Illustration)](docs/assets/architecture.svg)

```mermaid
flowchart LR
  G[Gladys Assistant] <-->|REST /api/integration/v1/* + WebSocket| I[Container gladys-trafikverket-train]
  I -->|HTTPS POST, XML-Abfrage, LOGIN-Schlüssel| A[api.trafikinfo.trafikverket.se/v2/data.json<br/>TrainStation, TrainAnnouncement, TrainStationMessage]
  I --- D[(/data<br/>Bahnhöfe, gesehene Ereignisse)]
```

Beim Start liest die Integration die angekündigten Bahnhöfe (`TrainStation`, Schema 1.5) und löst deine Eingaben auf: „Cst“, „Stockholm C“ oder „Stockholms central“ ist der Bahnhof `Cst`. Dann liest sie die nächsten Abfahrten jedes verfolgten Bahnhofs (`TrainAnnouncement`, Schema 2.0, `ActivityType` „Avgang“) in ihrem eigenen Takt, eine Anfrage pro Bahnhof, und behält die Züge der gewählten Produkte und Richtung; alle 5 Minuten liest sie die Meldungen jedes Bahnhofs (`TrainStationMessage`). Jede Abfrage wird mit der vorherigen verglichen, um die Szenen-Auslöser auszulösen. Jede Anfrage ist eine an die API gesendete XML-Abfrage, jeder Text darin maskiert; die Antwort ist JSON.

```mermaid
sequenceDiagram
  participant U as Benutzer
  participant G as Gladys
  participant I as Integration
  participant A as API von Trafikverket
  I->>A: Bahnhöfe (einmal pro Woche)
  I->>G: entdeckte Geräte (Bahnhöfe)
  U->>G: legt „Trafikverket Stockholm C (Pendeltåg → Uppsala)“ an
  G->>I: device-created
  loop jede Minute (Abfahrten), alle 5 Minuten (Meldungen)
    I->>A: Abfahrten und Meldungen jedes verfolgten Bahnhofs
    A-->>I: Antworten
    I->>G: Zustände (nächster Zug, Wartezeiten, Verspätung, Verkehrslage)
    I->>G: Szenen-Ereignisse (fährt bald, Ausfall, Verspätung, Gleis, Meldung…)
  end
  G->>I: widget-get / Szenen-Aktion
  I-->>G: Inhalt der letzten Abfrage (neu gelesen, wenn älter als 90 s)
```

### Transport

Nur Cloud (`"transports": ["cloud"]`): Der Katalog zeigt das Cloud-Abzeichen. Die Integration kontaktiert `api.trafikinfo.trafikverket.se` mit deinem Schlüssel; nur die verfolgten Bahnhöfe werden abgefragt. Der Live-Stream (SSE) der API wird nicht genutzt. Es gibt keinen lokalen Zugang und daher keine Schaltfläche „Lokale Verbindung bevorzugen“.

## Geräte und Funktionen

| Gerät                    | Funktion                           | Kategorie / Typ              | Werte                                                                     |
| ------------------------ | ---------------------------------- | ---------------------------- | ------------------------------------------------------------------------- |
| Trafikverket \<Bahnhof\> | Nächster Zug                       | `text` / `text`              | „SJ Regional 3529 → Karlstad C · 11 Min. (+8 Min. Verspätung) · Gleis 15“ |
| Trafikverket \<Bahnhof\> | Wartezeit, Wartezeit des folgenden | `duration` / `integer`       | 0 … 180 min                                                               |
| Trafikverket \<Bahnhof\> | Verspätung                         | `duration` / `integer`       | 0 … 180 min                                                               |
| Trafikverket \<Bahnhof\> | Verkehrslage                       | `text` / `text`              | „Information: Signalfel mellan Stockholm C och Uppsala C“                 |
| Trafikverket \<Bahnhof\> | Laufende Meldungen                 | `counter-sensor` / `integer` | 0 … 20                                                                    |

Nachts, ohne Zug, behalten die Wartezeiten ihren letzten Wert (eine 0 würde einen Zug jetzt ankündigen); die Verspätung wird nur veröffentlicht, wenn Trafikverket eine Prognose liefert.

## Szenen-Auslöser, Aktionen und Widgets

![Die zwei Widgets: die Abfahrtstafel von Stockholm C und die Meldungen zweier Bahnhöfe (generierte Illustration, kein Screenshot)](docs/assets/widgets.de.png)

**Szenen-Auslöser** (einmal pro Übergang; die erste Abfrage dient als Referenz und löst nichts aus):

- **Zug fährt bald ab**: Ein Zug eines verfolgten Bahnhofs fährt in 2, 5, 10, 15, 20 oder 30 Minuten ab, nach seiner erwarteten Zeit. Filter: Bahnhof, Minuten.
- **Zug fällt aus**: Ein Zug der nächsten zwei Stunden an einem verfolgten Bahnhof fällt aus. Filter: Bahnhof.
- **Zug verspätet**: Die Verspätung eines Zuges der nächsten zwei Stunden erreicht 5, 10, 15 oder 30 Minuten. Filter: Bahnhof, erreichte Verspätung.
- **Gleiswechsel**: Ein Zug der nächsten zwei Stunden fährt von einem anderen Gleis ab. Filter: Bahnhof.
- **Meldung an einem Bahnhof**: Eine Meldung der Anzeigen, Durchsagen oder Bahnsteiganzeigen eines verfolgten Bahnhofs wird veröffentlicht. Filter: Bahnhof, Art.
- **Meldung beendet**: Sie ist vorbei. Filter: Bahnhof, Art.

**Szenen-Aktionen**: **nächste Züge** eines Bahnhofs (Zug, Ziel, Wartezeit, Uhrzeit, Gleis, Verspätung, der folgende, ein Satz) und **Meldungen eines Bahnhofs** (Zustand, Anzahl, Titel, Text, ein Satz).

**Widgets**: **Trafikverket-Abfahrten** (ein verfolgter Bahnhof, mehrere in einer Liste oder ein beliebiger, in den Einstellungen eingegebener Bahnhof) und **Trafikverket-Meldungen** (deine Bahnhöfe oder die Anzeigen aller schwedischen Bahnhöfe).

Beispiele:

- Wenn **der Pendeltåg nach Märsta in 10 Minuten in Stockholm C abfährt** → die Flurlampe grün einschalten.
- Wenn **dein Zug ausfällt**, **15 Minuten Verspätung hat** oder **auf ein anderes Gleis wechselt** → `{{triggerEvent.data.summary}}` an dein Telefon senden.
- Jeden Werktag um 7:30 → **die nächsten Züge** deines Bahnhofs **lesen** und die `summary` vom Küchenlautsprecher sprechen lassen.

## Voraussetzungen

- Gladys Assistant **5.3.0** oder neuer (Widgets und Szenen-Auslöser externer Integrationen, Katalog-Schlüsselwörter und -Länder von Gladys 5.3). Ältere Instanzen können die Integration nicht installieren.
- Ein kostenloser persönlicher Schlüssel der offenen API von Trafikverket: Registriere dich im [Datenportal von Trafikverket](https://data.trafikverket.se/) und kopiere deinen Schlüssel.

## Installation

- **Aus dem Store** von Gladys (Integrationen → Externe Integrationen), mit einem Klick, sobald indexiert.
- **Über die URL des Repositorys**: `https://github.com/William-De71/gladys-trafikverket-train`.
- **Entwicklermodus**: das Image lokal bauen (`docker build -t gladys-trafikverket-train .`) und aus Gladys installieren.

## Konfiguration

| Feld                 | Beschreibung                                                                                  |
| -------------------- | --------------------------------------------------------------------------------------------- |
| API-Schlüssel        | Dein persönlicher Schlüssel der offenen API von Trafikverket (geheim).                        |
| Bahnhof (1 bis 3)    | Eine Signatur („Cst“, „G“) oder ein Name („Stockholm C“, „Göteborg C“).                       |
| Zuggattungen         | „Pendeltåg“, „SJ Snabbtåg“, „SJ \| Mälartåg“. Leer: alle Züge.                                |
| Richtung             | Bahnhöfe, zu denen der Zug fährt oder an denen er hält: „Uppsala \| Märsta“. Leer: alle Züge. |
| Abfrage der Bahnhöfe | 30 s, 1 min (Standard), 2 min oder 5 min.                                                     |
| Sprache der Texte    | Namen der Geräte, Zusammenfassungen und Ausgaben der Szenen.                                  |

Schaltflächen: **Verbindung testen**, **Bahnhof suchen** (Name und Signatur jedes gefundenen Bahnhofs), **Bahnhof hinzufügen**, **Bahnhof entfernen**, **Bahnhöfe auflisten** (die Bahnhöfe über die drei des Formulars hinaus, in der Gladys-Konfiguration gespeichert) und **Diagnose** (schreibt Bahnhöfe, letzte Züge, Meldungen, Fehler und Anfragen in den Tab Protokolle, nie den Schlüssel).

## Verwendung

1. Gib deinen API-Schlüssel und einen bis drei Bahnhöfe ein — mehr mit **Bahnhof hinzufügen** — (bei Bedarf mit Zuggattungen und Richtung) und speichere.
2. Lege im Tab **Entdecken** die Geräte „Trafikverket …“ an.
3. Füge die Widgets **Trafikverket-Abfahrten** und **Trafikverket-Meldungen** einem Dashboard hinzu und baue Szenen mit den Auslösern oben.

## Entwicklung

```bash
npm install
npm test                       # node --test, nie mit dem Netzwerk
npm run lint && npm run format:check
npx github:GladysAssistant/integration-store . --skip-image-check
scripts/build-cover.sh         # cover.jpg aus docs/assets/cover.svg
docs/illustrations/render.sh   # docs/assets/widgets.<lang>.png
node .github/scripts/release.mjs next
```

Lokal liest das SDK `GLADYS_HOST_API_URL`, `GLADYS_INTEGRATION_TOKEN` und `GLADYS_INTEGRATION_SELECTOR`; `TRAFIKVERKET_API_URL` lenkt die Integration auf eine andere Adresse (einen Mock); `DEBUG=gladys-integration-sdk` zeigt die SDK-Protokolle und prüft jeden Widget-Inhalt. Die Tests nutzen erfundene Antworten nach den dokumentierten Formaten der API (`test/fixtures/`): Die Integration lief nie mit einem echten Schlüssel. Die Regeln des Projekts stehen in [CLAUDE.md](CLAUDE.md).

## Veröffentlichungsprozess

![Veröffentlichungskette (Illustration)](docs/assets/release-pipeline.svg)

Jeder Merge auf `main` startet die CI und berechnet dann die Version aus den [Conventional Commits](https://www.conventionalcommits.org/) seit dem letzten Tag: `feat` → Minor, `fix` / `perf` → Patch, `!` oder `BREAKING CHANGE` → Major (unter 1.0.0 ein Minor); `docs`, `chore`, `ci`, `test`, `style`, `refactor`, `build` allein veröffentlichen nichts. Der Changelog-Abschnitt wird erzeugt, der Tag gepusht, das Multi-Architektur-Image gebaut, dann erhält `main` den Release-Commit, das GitHub Release wird angelegt und ein letzter Job prüft das öffentliche Image, den Store-Validator und das Topic.

- Der Titel des Pull Requests wird zum Squash-Commit und dann zur Changelog-Zeile: Schreibe ihn auf Englisch, für den Benutzer (`pr-title.yml` prüft ihn). Bearbeite `CHANGELOG.md` nie von Hand.
- 1.0.0 ist eine Entscheidung: Actions → Release → Run workflow mit `release-as: 1.0.0`. `dry-run` zeigt Version und Notizen, ohne zu veröffentlichen.
- **Geschützter Branch**: Rulesets verlangen einen Pull Request auf `main` und sperren die `v*`-Tags; nur der Maintainer und Deploy Keys kommen durch. Das Release pusht mit dem Deploy Key der Umgebung `release` (Secret `RELEASE_DEPLOY_KEY`, nur `main`): Ein Lauf von einem anderen Branch erhält ihn nie. `build.yml` und `github-release.yml` starten nicht bei einem Tag: Das Release ruft sie auf, oder starten Sie sie von Hand (Actions → Run workflow, mit `version` für das Image), um ein Release abzuschließen.
- Mache nach dem ersten Release das Paket auf `ghcr.io` öffentlich (Package settings → Change visibility), sonst kann Gladys es nicht laden.

## Fehlerbehebung

Siehe [docs/de.md](docs/de.md#fehlerbehebung). Melde Probleme mit den Versionen von Gladys und der Integration, dem betroffenen Bahnhof und den Zeilen der Schaltfläche **Diagnose**.

## Mitwirken

Issues und Pull Requests sind willkommen. Führe `npm run format:check && npm run lint && npm test` aus, bevor du einen Pull Request öffnest, und ändere keine externe ID und keinen gespeicherten Schlüssel (siehe [CLAUDE.md](CLAUDE.md)).

## Sicherheit

Siehe [SECURITY.md](SECURITY.md): Melde Schwachstellen vertraulich. Der API-Schlüssel wird von Gladys als Geheimnis gespeichert, nur an die API von Trafikverket gesendet (in der XML-Abfrage) und nie protokolliert; die Integration läuft schreibgeschützt und ohne Root-Rechte in ihrem Container.

## Kommende Screenshots

Die Bilder oben sind Illustrationen, keine Screenshots. Echte Screenshots kommen nach `docs/assets/screenshots/` (PNG, 1280 × 800): `configuration.png`, `discovery.png`, `device.png`, `scene.png`.

## Lizenz

[Apache License 2.0](LICENSE) — siehe auch [NOTICE](NOTICE). Die Bahnhöfe, Abfahrten und Meldungen stammen aus der offenen API von Trafikverket, unter CC0 veröffentlicht und mit deinem eigenen Schlüssel gelesen: Die Widgets zeigen die Quelle und die Uhrzeit jeder Abfrage. Danke an die Dokumentation und das SDK von Gladys, an Trafikverket für seine offenen Daten und an pytrafikverket und tagradar (MIT) für die Dokumentation der Abfragen.
