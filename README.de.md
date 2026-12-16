# Gladys Marées France

[English](README.md) · [Français](README.fr.md) · **Deutsch** · [Español](README.es.md)

[![Lizenz: Apache-2.0](https://img.shields.io/badge/Lizenz-Apache--2.0-blue.svg)](LICENSE)
[![Neueste Version](https://img.shields.io/github/v/release/William-De71/gladys-marees-france?sort=semver)](https://github.com/William-De71/gladys-marees-france/releases)
[![CI](https://img.shields.io/github/actions/workflow/status/William-De71/gladys-marees-france/release.yml?branch=main&label=CI)](https://github.com/William-De71/gladys-marees-france/actions/workflows/release.yml)
[![Gladys](https://img.shields.io/badge/Gladys-%E2%89%A5%205.3.0-2f6fb5)](https://gladysassistant.com)

![Marées France für Gladys Assistant](cover.jpg)

Externe Integration für [Gladys Assistant](https://gladysassistant.com) zu den **Gezeiten französischer Häfen**: Zeiten und Höhen von Hoch- und Niedrigwasser, Koeffizienten und die aktuelle Wasserhöhe, lokal aus offenen Daten berechnet: den Pegelkonstanten von [TICON-4](https://www.seanoe.org/data/00980/109129/) und den vom [SHOM](https://www.data.gouv.fr/datasets/references-altimetriques-maritimes) veröffentlichten Referenzhöhen (Frankreich und Überseegebiete). Szenen lösen vor jeder Gezeit oder bei Springtiden aus, und drei Widgets zeigen die Kurve des Tages, die nächsten Gezeiten und die Koeffizienten.

Benutzerdokumentation: [English](docs/en.md) · [Français](docs/fr.md) · [Deutsch](docs/de.md) · [Español](docs/es.md).

> Community-Integration, weder mit dem SHOM verbunden noch von ihm unterstützt. Dies sind keine amtlichen Vorhersagen: nie zur Navigation verwenden.

## Funktionen

- Bis zu **5 Häfen** aus 190: Auswahl in einer Liste oder per Name (Suche ohne Akzente und Groß-/Kleinschreibung), nie JSON. 82 haben einen eigenen Pegel; die 108 anderen, mit **≈** markiert, werden aus einem Nachbarhafen abgeleitet.
- Ein **Gerät pro Hafen**: aktuelle Wasserhöhe, steigende oder fallende Gezeit, nächste Gezeit im Klartext, Minuten bis zum nächsten Hoch- und Niedrigwasser und deren Höhen, Koeffizient des nächsten Hochwassers und höchster Koeffizient von morgen.
- **2 Szenenauslöser** (Hoch- oder Niedrigwasser in N Minuten oder jetzt; Springtide mit Koeffizient ≥ N), **1 Szenenaktion** (nächste Gezeit lesen) und **3 Widgets** (siehe unten).
- **Kein Netzwerk, kein Konto**: Die Gezeiten werden täglich im Container berechnet, die Zustände jede Minute.
- Vier Sprachen überall: Englisch, Französisch, Deutsch, Spanisch.

## Funktionsweise

![Architektur: Gladys spricht mit dem Container der Integration, der die Gezeiten aus mitgelieferten Daten berechnet (Illustration)](docs/assets/architecture.svg)

```mermaid
flowchart LR
  G[(Gladys)] -- "REST /api/integration/v1/* + WebSocket" --> I[Container gladys-marees-france]
  I -- "Geräte, Zustände, Szenenereignisse, Widgets" --> G
  T["TICON-4: Konstanten von 80 Pegeln"] --> I
  L["SHOM: Referenzhöhen der Häfen"] --> I
  I --> D[("/data: bereits ausgelöste Ereignisse")]
```

Von der Konfiguration zum Zustand:

```mermaid
sequenceDiagram
  participant U as Benutzer
  participant G as Gladys
  participant I as Integration
  U->>G: wählt „Brest“ in der Konfiguration
  G->>I: Konfiguration aktualisiert
  I->>I: berechnet Gezeiten, Höhen, Koeffizienten
  I->>G: Gerät „Gezeiten Brest“ erkannt
  U->>G: Entdecken, dann Gerät hinzufügen
  G->>I: Gerät erstellt
  I->>G: alle Zustände
  loop jede Minute
    I->>G: Countdowns, Höhe (5-Minuten-Schritte)
    I->>G: erreichte Szenenereignisse (einmal)
  end
```

Die Berechnung ist eine harmonische Vorhersage ([neaps](https://github.com/openwatersio/neaps), MIT) mit den Konstanten der Pegel (TICON-4, CC BY 4.0, über die [slackwater-Datenbank](https://github.com/openwatersio/slackwater-database)). Die Höhen beziehen sich auf Seekartennull dank des mittleren Wasserstands, den der SHOM unter der Licence Ouverte 2.0 veröffentlicht. Die Koeffizienten folgen ihrer Definition, aus der halbtägigen Gezeit von Brest. Ein Hafen ohne Pegel (≈) übernimmt die Gezeit eines Nachbarn, zeitlich verschoben und zwischen den Referenzhöhen skaliert.

Genauigkeit gegenüber 8 Tagen amtlicher Vorhersagen: 5 Minuten (höchstens 13) und 3 cm in Brest, Koeffizienten auf 2 Punkte genau; 10 Minuten (höchstens 26) und 1 cm in Fort-de-France. Für die ungefähren Häfen ergeben Tests zwischen Pegeln einen Median von 4 Minuten und 5 cm, mit Abweichungen, die stellenweise 20 Minuten überschreiten können. Das Wetter (Wind, Luftdruck) wird nie berücksichtigt.

### Transport

`transports: ["local"]`: Die Integration nutzt nie das Netzwerk, alle Daten sind im Image enthalten.

## Geräte und Funktionen

| Funktion                                 | Kategorie / Typ              | Einheit |
| ---------------------------------------- | ---------------------------- | ------- |
| Wasserhöhe                               | `level-sensor` / `decimal`   | m       |
| Gezeit (steigend / fallend)              | `text` / `text`              | —       |
| Nächste Gezeit (Klartext)                | `text` / `text`              | —       |
| Hochwasser in / Niedrigwasser in         | `duration` / `integer`       | Minuten |
| Höhe des nächsten Hoch- / Niedrigwassers | `level-sensor` / `decimal`   | m       |
| Koeffizient, höchster Koeffizient morgen | `counter-sensor` / `integer` | —       |

Ein Gerät „Gezeiten &lt;Hafen&gt;“ pro Hafen, externe ID auf Basis des SHOM-Codes (`BREST`, `FORT-DE-FRANCE`). Koeffizienten gibt es nur für die Häfen am Ärmelkanal und am Atlantik. Höhen über Seekartennull.

## Szenenauslöser, Aktionen und Widgets

![Die drei Widgets: Gezeit des Tages mit Kurve, nächste Gezeiten, Koeffizienten (generierte Illustration, kein Screenshot)](docs/assets/widgets.de.png)

**Widgets**: Gezeit des Tages (Wasserhöhe, Tendenz, nächste Gezeit, Koeffizient, Tageskurve mit Hoch- und Niedrigwasser), Nächste Gezeiten (die nächsten acht, datiert, mit Koeffizient), Gezeitenkoeffizienten (zwei Wochen als Balken, Spitze und nächste Springtide). Gemeinsame Einstellung: der Hafen (leer = der erste der Konfiguration).

**Auslöser**:

- **Gezeiten: Hoch- oder Niedrigwasser** — zur Zeit der Gezeit oder 15 Min. bis 6 Std. vorher; Filter Hafen und Gezeitentyp.
- **Gezeiten: Springtide** — ein Hochwasser mit Koeffizient ≥ 70 bis 115, zu seiner Zeit oder bis zum Vortag; das folgende Niedrigwasser wird mitgeliefert (Wattfischen).

**Aktion**: die nächste Gezeit (Hoch-, Niedrigwasser oder die nächste) eines Hafens lesen, mit einer Zusammenfassung für eine Nachricht.

Beispiele:

- 1 Std. vor Hochwasser in Saint-Malo → „Hochwasser um 10:40 (10,49 m, Koeff. 56)“ per Telegram senden.
- Am Vortag einer Springtide mit Koeffizient ≥ 95 → die Familie mit der Zeit des Niedrigwassers benachrichtigen.
- Bei Niedrigwasser → den Rollladen des Bootsstegs schließen (oder ein anderes Gerät schalten).

## Voraussetzungen

- Gladys Assistant **5.3.0** oder neuer (Katalog-Suchbegriffe und Länder von Gladys 5.3, Widgets und Szenen): ältere Instanzen können die Integration nicht installieren.
- Kein Internetzugang, kein Konto, kein Schlüssel.

## Installation

- **Aus dem Store**: Integrationen → Marées France → Installieren.
- **Über die Repository-URL**: Integrationen → externe Integration → `https://github.com/William-De71/gladys-marees-france`.
- **Entwicklermodus**: `npm start` mit den von Gladys bereitgestellten Variablen (siehe Entwicklung).

## Konfiguration

| Feld              | Standard    | Rolle                                                                          |
| ----------------- | ----------- | ------------------------------------------------------------------------------ |
| Hafen             | —           | Der Haupthafen aus der Liste (Anfangsbuchstaben tippen, um hinzuspringen)      |
| Weitere Häfen     | —           | Bis zu vier weitere, nach Namen, durch Kommas getrennt (`Saint-Malo, Roscoff`) |
| Sprache der Texte | automatisch | Gerätenamen, Textzustände und Szenen-Zusammenfassungen                         |

Schaltflächen: **Hafen suchen** (prüft einen Namen), **Neu berechnen**, **Diagnose** (schreibt den Zustand der Integration in den Reiter Protokolle, für einen Fehlerbericht: Gladys übergibt `DEBUG` nicht an den Container).

## Verwendung

1. Einen Hafen wählen, eventuell weitere per Name.
2. **Entdecken**, dann die Geräte „Gezeiten …“ hinzufügen.
3. Die Widgets einem Dashboard hinzufügen und Szenen mit den Auslösern und der Aktion erstellen.

## Entwicklung

```bash
npm install
npm test                       # node --test, nie mit Netzwerkzugriff
npm run lint                   # ESLint
npm run format:check           # Prettier
npx github:GladysAssistant/integration-store . --skip-image-check
node scripts/build-ports.mjs  # Hafendaten aus offenen Daten (siehe Skript)
scripts/build-cover.sh         # cover.jpg aus docs/assets/cover.svg
docs/illustrations/render.sh   # docs/assets/widgets.<Sprache>.png
```

Lokal liest das SDK `GLADYS_HOST_API_URL`, `GLADYS_INTEGRATION_TOKEN` und `GLADYS_INTEGRATION_SELECTOR` (von Gladys im Entwicklermodus bereitgestellt); `TZ` legt die Zeitzone fest. `DEBUG=gladys-integration-sdk` zeigt die SDK-Protokolle.

Die Tests vergleichen die lokale Berechnung mit amtlichen Vorhersagen für Brest und Fort-de-France und decken die 190 Häfen ab, lokale Tage und Zeitumstellung, Geräte (die Felder, die der Erkennungsbildschirm verlangt), Szenenereignisse (nur einmal, 10 Minuten Kulanz), Widgets (`validateWidgetContent`), Manifest, vier Sprachen, Release-Skript und die ganze Integration gegen das Fake-Gladys des SDK. `test/structure.test.js` friert alle bei Benutzern gespeicherten Schlüssel ein, Hafencodes inklusive.

## Release-Prozess

![Release-Pipeline (Illustration)](docs/assets/release-pipeline.svg)

Jeder Merge auf `main` startet die CI und berechnet dann die Version aus den [Conventional Commits](https://www.conventionalcommits.org/) seit dem letzten Tag: `feat` → Minor, `fix` / `perf` → Patch, `!` oder `BREAKING CHANGE` → Major (Minor unter 1.0.0); `docs`, `chore`, `ci`, `test`, `style`, `refactor`, `build` allein veröffentlichen nichts. Der Changelog-Abschnitt wird erzeugt, der Tag gepusht, das Multi-Architektur-Image gebaut, dann erhält `main` den Release-Commit, das GitHub-Release wird erstellt und ein letzter Job prüft das öffentliche Image, den Store-Validator und das Topic.

- Der Titel des Pull Requests wird zum Squash-Commit und dann zur Changelog-Zeile: auf Englisch und für den Benutzer schreiben (`pr-title.yml` prüft es). `CHANGELOG.md` nie von Hand bearbeiten.
- 1.0.0 ist eine Entscheidung: Actions → Release → Run workflow mit `release-as: 1.0.0`. `dry-run` zeigt Version und Notizen, ohne etwas zu veröffentlichen.
- **Geschützter Branch**: Rulesets verlangen einen Pull Request auf `main` und sperren die `v*`-Tags; nur der Maintainer und Deploy Keys kommen durch. Das Release pusht mit dem Deploy Key der Umgebung `release` (Secret `RELEASE_DEPLOY_KEY`, nur `main`): Ein Lauf von einem anderen Branch erhält ihn nie. `build.yml` und `github-release.yml` starten nicht bei einem Tag: Das Release ruft sie auf, oder starten Sie sie von Hand (Actions → Run workflow, mit `version` für das Image), um ein Release abzuschließen.
- Nach dem ersten Release das Paket `ghcr.io` öffentlich machen (Package settings → Change visibility), sonst kann Gladys es nicht herunterladen.

## Fehlerbehebung

Siehe [docs/de.md](docs/de.md#fehlerbehebung). Probleme mit den Versionen von Gladys und der Integration, dem betroffenen Hafen und der Ausgabe der Schaltfläche **Diagnose** (Reiter Protokolle) melden.

## Mitwirken

Issues und Pull Requests willkommen. Vor einem Pull Request `npm run format:check && npm run lint && npm test` ausführen und alle externen IDs und gespeicherten Schlüssel unverändert lassen (siehe [CLAUDE.md](CLAUDE.md)).

## Sicherheit

Siehe [SECURITY.md](SECURITY.md): Schwachstellen vertraulich melden. Die Integration hat weder Geheimnis noch Konto; sie schreibt nur in `/data`.

## Kommende Screenshots

Die Bilder oben sind Illustrationen, keine Screenshots. Echte Screenshots kommen nach `docs/assets/screenshots/` (PNG, 1280 × 800): `configuration.png`, `discovery.png`, `device.png`, `scene.png`.

## Lizenz

[Apache-Lizenz 2.0](LICENSE) — siehe auch [NOTICE](NOTICE). Gezeitenkonstanten: TICON-4 (Hart-Davis, Dettmering, Seitz), CC BY 4.0. Referenzhöhen: SHOM, Références Altimétriques Maritimes, Licence Ouverte 2.0. Dank an die Dokumentation und das SDK von Gladys sowie an das Projekt neaps / slackwater.
