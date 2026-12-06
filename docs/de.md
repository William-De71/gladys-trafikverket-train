# Trafikverket Train

## Überblick

Diese Integration bringt die **schwedischen Züge** über die offene API von **Trafikverket**, der schwedischen Verkehrsbehörde, in Gladys. Sie liefert die **nächsten Züge in Echtzeit, mit Verspätung und Gleis**, an den Bahnhöfen deiner Wahl (drei im Formular, bis zu 10 weitere per Schaltfläche), gefiltert nach Produkt oder Betreiber und nach Richtung. Außerdem verfolgt sie die **Meldungen** jedes Bahnhofs: die Texte seiner Anzeigen, Durchsagen und Bahnsteiganzeigen (Bauarbeiten, Ersatzbusse, defekter Aufzug…). Jeder Bahnhof wird zu einem Gerät für ein Dashboard und für Szenen.

Die Daten stammen aus der **offenen API von Trafikverket** (`api.trafikinfo.trafikverket.se`), mit deinem eigenen kostenlosen Schlüssel; sie stehen unter CC0. Jeder verfolgte Bahnhof wird mit einer Anfrage gelesen, standardmäßig jede Minute (alle 10 Minuten, solange kein Bahnhof in der nächsten halben Stunde einen Zug ankündigt, nachts). Die Meldungen werden alle 5 Minuten gelesen. Die Liste der Bahnhöfe behält die Integration und liest sie einmal pro Woche neu. Trafikverket veröffentlicht kein Kontingent: Die Integration bleibt trotzdem unter 150 Anfragen pro 5 Minuten.

Trafikverket liefert die **prognostizierte Zeit** jedes Zuges: Die Verspätung ist der Abstand zum Fahrplan. **Gleiswechsel** (der Hinweis „Spårändrat“) und **ausfallende Züge** werden angezeigt. Bahnhofsnamen, Zugprodukte, Hinweise und Meldungen bleiben auf Schwedisch, wie Trafikverket sie schreibt.

**Bisher nie mit einem echten Schlüssel getestet**: Die Integration wurde nach den dokumentierten Formaten der API geschrieben. Bitte melde, was du siehst (Schaltfläche **Diagnose**).

Dies ist eine **Cloud**-Integration: Sie kontaktiert `api.trafikinfo.trafikverket.se` mit deinem Schlüssel. Sonst verlässt nichts dein Netzwerk. Nicht mit Trafikverket verbunden.

## Voraussetzungen

- Gladys Assistant 5.3.0 oder neuer.
- Ein kostenloser Schlüssel der offenen API von Trafikverket: Registriere dich im Datenportal [data.trafikverket.se](https://data.trafikverket.se/) und kopiere dann den Schlüssel, den es dir gibt. Behalte ihn für dich: Trafikverket bittet darum, ihn nicht weiterzugeben.

## Konfiguration

| Feld                        | Was eintragen                                                                                                   |
| --------------------------- | --------------------------------------------------------------------------------------------------------------- |
| API-Schlüssel               | Dein persönlicher Schlüssel der offenen API von Trafikverket.                                                   |
| Bahnhof 1, 2, 3             | Die Signatur des Bahnhofs („Cst“, „G“, die Codes der schwedischen Fahrpläne) oder sein Name („Stockholm C“).    |
| Zuggattungen oder Betreiber | Nur diese Züge: „Pendeltåg“, „SJ Snabbtåg“, „SJ \| Mälartåg“. Leer: alle Züge.                                  |
| Richtung                    | Nur Züge, die zu diesen Bahnhöfen fahren oder dort halten: „Uppsala \| Märsta“. Leer: alle Richtungen.          |
| Abfrage der Bahnhöfe        | Alle 30 Sekunden, jede Minute, alle 2 Minuten oder alle 5 Minuten.                                              |
| Sprache der Texte           | Namen der Geräte, Zusammenfassungen und Ausgaben der Szenen. Die Texte von Trafikverket bleiben auf Schwedisch. |

Die Schaltfläche **Bahnhof suchen** liefert die Bahnhöfe mit ein paar Wörtern, mit ihrer Signatur („Göteborg C [G]“). Ein Name funktioniert auch („Stockholm C“, „Stockholms central“), mit oder ohne schwedische Buchstaben; teilen sich mehrere Bahnhöfe den Namen („Stockholm“), gib den vollen Namen oder die Signatur ein. **Verbindung testen** prüft den Schlüssel und liest jeden Bahnhof sofort.

Die **Richtung** berücksichtigt das Ziel und die nächsten Halte des Zuges: „Uppsala“ behält den Zug nach Gävle C, der in Uppsala C hält. Die **Zuggattungen** vergleichen das Produkt („Pendeltåg“, „SJ Regional“) und den Betreiber („SJ“, „MTRN“).

Mehr Bahnhöfe als die drei des Formulars (Zuhause, Arbeit, Schule…): **Bahnhof hinzufügen** nimmt dieselben drei Felder — Bahnhof, Zuggattungen, Richtung — und verfolgt bis zu 10 weitere Bahnhöfe. **Bahnhöfe auflisten** zeigt alle verfolgten Bahnhöfe nummeriert; **Bahnhof entfernen** nimmt diese Nummer (oder den Namen). Die hinzugefügten Bahnhöfe werden in der Konfiguration von Gladys gespeichert und folgen so seinen Backups.

## Verwendung

### Geräte

Lege im Tab **Entdecken** die gewünschten Geräte an, **Trafikverket \<Bahnhof\>**:

- der nächste Zug als Text („SJ Regional 3529 → Karlstad C · 11 Min. (+8 Min. Verspätung) · Gleis 15 (geändert)“);
- die Wartezeit des nächsten und des folgenden Zuges (Minuten) und die Verspätung des nächsten (Minuten);
- die Meldungen als Text („Information: Signalfel mellan Stockholm C och Uppsala C“) und die Zahl der laufenden Meldungen.

Nachts, ohne Zug, behalten die Wartezeiten ihren letzten Wert.

### Meldungen

Trafikverket veröffentlicht die Texte der **Anzeigen** eines Bahnhofs, seiner **Durchsagen** und seiner **Bahnsteiganzeigen**, jeweils mit einem Zeitraum. Derselbe Text kommt oft auf mehreren davon: Er wird einmal behalten. Trafikverket gibt ihnen keine Schwere: Ein Bahnhof mit einer laufenden Meldung ist „Information“, sonst „Normaler Betrieb“. Meldungen, die in den nächsten drei Tagen beginnen, werden als demnächst angezeigt.

### Dashboard-Widgets

![Das Widget Trafikverket-Abfahrten von Stockholm C und das Widget Trafikverket-Meldungen zweier Bahnhöfe (generierte Illustration, kein Screenshot)](https://raw.githubusercontent.com/William-De71/gladys-trafikverket-train/main/docs/assets/widgets.de.png)

- **Trafikverket-Abfahrten**: die Abfahrtstafel eines Bahnhofs: eine Zeile pro Zug, mit planmäßiger Zeit, Produkt, Ziel, Verspätung („+8“) und Gleis. Die Zeile wird orange, wenn der Zug 5 Minuten oder mehr Verspätung hat oder das Gleis wechselt, rot, wenn er ausfällt. Die Einstellung **Angezeigte Züge** legt die Zahl der Zeilen fest. Wähle einen verfolgten Bahnhof oder gib in den Widget-Einstellungen einen beliebigen Bahnhof (und Zuggattungen) ein. Mit **Mehrere Bahnhöfe** zeigt ein Widget mehrere Bahnhofsgeräte.
- **Trafikverket-Meldungen**: der Zustand deiner Bahnhöfe, dann die laufenden und kommenden Meldungen mit ihrem Zeitraum. Tippe auf eine Karte für den vollen Text. Mit **Alle Bahnhöfe** die Meldungen der Anzeigen aller schwedischen Bahnhöfe.

### Szenen

Auslöser, einmal pro Änderung (die erste Abfrage ist nur eine Referenz):

- **Trafikverket: Zug fährt bald ab**: Ein Zug eines verfolgten Bahnhofs fährt in 2, 5, 10, 15, 20 oder 30 Minuten ab, gezählt nach seiner Prognose.
- **Trafikverket: Zug fällt aus**: Ein Zug der nächsten zwei Stunden an einem verfolgten Bahnhof fällt aus.
- **Trafikverket: Zug verspätet**: Die Verspätung eines Zuges der nächsten zwei Stunden erreicht 5, 10, 15 oder 30 Minuten (die höchste erreichte Marke). Kreuze 5, 10, 15 und 30 an für jede Verspätung ab 5 Minuten.
- **Trafikverket: Gleiswechsel**: Ein Zug der nächsten zwei Stunden fährt von einem anderen Gleis ab.
- **Trafikverket: Meldung an einem Bahnhof**: Eine Meldung der Anzeigen, Durchsagen oder Bahnsteiganzeigen eines verfolgten Bahnhofs wird veröffentlicht.
- **Trafikverket: Meldung beendet**: Sie ist beendet.

Jeder liefert einen fertigen Satz, `{{triggerEvent.data.summary}}`, und seine Werte (Zug, Ziel, Zeit, Gleis, Verspätung, Titel, Text…). Die Aktionen **Trafikverket: nächste Züge** und **Trafikverket: Meldungen eines Bahnhofs** liefern dieselbe Art von Werten, für eine Nachricht oder eine Bedingung.

Beispiele:

- Wenn der Pendeltåg nach Märsta in 10 Minuten ab Stockholm C fährt → die Flurlampe grün schalten.
- Wenn dein Zug ausfällt, 15 Minuten Verspätung hat oder das Gleis wechselt → die Zusammenfassung an dein Handy schicken.
- Jeden Werktag um 7:30 → die nächsten Züge deines Bahnhofs lesen und vom Küchenlautsprecher ansagen lassen.

### Transport

Nur Cloud: Die Daten kommen aus dem Internet. Nur die verfolgten Bahnhöfe werden bei der API von Trafikverket abgefragt, einer nach dem anderen.

## Fehlerbehebung

- **„Trafikverket lehnt den API-Schlüssel ab“**: Prüfe den Schlüssel auf data.trafikverket.se; ein abgelehnter Schlüssel wird nie in einer Schleife wiederholt: Speichere die Konfiguration nach der Korrektur erneut.
- **„Unbekannt oder mehrdeutig“**: Nutze **Bahnhof suchen** und kopiere dann den genauen Namen oder die Signatur.
- **„Zu viele Anfragen an Trafikverket“**: Zu viele Bahnhöfe werden alle 30 Sekunden gelesen; wähle ein längeres Abfrageintervall.
- **Kein Zug**: Nachts schläft das Netz; der Bahnhof wird alle 10 Minuten gelesen.
- **„Trafikverket ist nicht erreichbar“**: Die Integration versucht es bei jeder Abfrage erneut; die letzten Züge bleiben auf den Widgets.
- **Ein Problem melden**: Drücke **Diagnose** und kopiere die Zeilen, die mit „Trafikverket diagnostic“ beginnen, aus dem Tab Protokolle in ein GitHub-Issue oder eine Antwort im Forum, mit den Versionen von Gladys und der Integration. Der Schlüssel steht dort nie.
