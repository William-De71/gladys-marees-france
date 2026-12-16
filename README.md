# Gladys Marées France

**English** · [Français](README.fr.md) · [Deutsch](README.de.md) · [Español](README.es.md)

[![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-blue.svg)](LICENSE)
[![Latest release](https://img.shields.io/github/v/release/William-De71/gladys-marees-france?sort=semver)](https://github.com/William-De71/gladys-marees-france/releases)
[![CI](https://img.shields.io/github/actions/workflow/status/William-De71/gladys-marees-france/release.yml?branch=main&label=CI)](https://github.com/William-De71/gladys-marees-france/actions/workflows/release.yml)
[![Gladys](https://img.shields.io/badge/Gladys-%E2%89%A5%205.3.0-2f6fb5)](https://gladysassistant.com)

![Marées France for Gladys Assistant](cover.jpg)

[Gladys Assistant](https://gladysassistant.com) external integration for the **tides of French harbors**: times and heights of high and low tides, coefficients and the water height at any moment, computed locally from open data: the tide gauge constants of [TICON-4](https://www.seanoe.org/data/00980/109129/) and the reference levels published by the [SHOM](https://www.data.gouv.fr/datasets/references-altimetriques-maritimes) (mainland France and overseas territories). Scenes fire before each tide or on spring tides, and three widgets show the curve of the day, the next tides and the coefficients.

User documentation: [English](docs/en.md) · [Français](docs/fr.md) · [Deutsch](docs/de.md) · [Español](docs/es.md).

> Community integration, neither affiliated with nor endorsed by the SHOM. These are not official predictions: never use them for navigation.

## Features

- Up to **5 harbors** among 190: picked in a drop-down list, or typed by name (search ignoring accents and case), never any JSON. 82 have their own tide gauge; the 108 others, marked **≈**, are derived from a neighboring one.
- One **device per harbor**: water height now, rising or falling tide, next tide in words, minutes to the next high and low tide and their heights, coefficient of the next high tide and highest coefficient of tomorrow.
- **2 scene triggers** (high or low tide in N minutes or now; spring tide of coefficient ≥ N), **1 scene action** (get the next tide) and **3 widgets** (below).
- **No network, no account**: the tides are computed in the container, every day, and the states every minute.
- Four languages everywhere: English, French, German, Spanish.

## How it works

![Architecture: Gladys talks to the integration container, which computes the tides from the data it ships (illustration)](docs/assets/architecture.svg)

```mermaid
flowchart LR
  G[(Gladys)] -- "REST /api/integration/v1/* + WebSocket" --> I[gladys-marees-france container]
  I -- "devices, states, scene events, widgets" --> G
  T["TICON-4: constants of 80 tide gauges"] --> I
  L["SHOM: reference levels of the harbors"] --> I
  I --> D[("/data: events already fired")]
```

From the configuration to a state:

```mermaid
sequenceDiagram
  participant U as User
  participant G as Gladys
  participant I as Integration
  U->>G: picks "Brest" in the configuration
  G->>I: configuration updated
  I->>I: computes tides, heights, coefficients
  I->>G: device "Tide Brest" discovered
  U->>G: Discover, then adds the device
  G->>I: device created
  I->>G: all its states
  loop every minute
    I->>G: countdowns, height (5-minute steps)
    I->>G: scene events reached (once)
  end
```

The computation is a harmonic prediction ([neaps](https://github.com/openwatersio/neaps), MIT) on the constants of the tide gauges (TICON-4, CC BY 4.0, through the [slackwater database](https://github.com/openwatersio/slackwater-database)). Heights are set above the chart datum with the mean level the SHOM publishes under the French Open Licence 2.0. Coefficients follow their definition, from the semi-diurnal tide of Brest. A harbor without a gauge (≈) takes the tide of a neighboring one, shifted in time and scaled between their reference levels.

Accuracy, against 8 days of official predictions: 5 minutes (13 at most) and 3 cm in Brest, coefficients within 2 points; 10 minutes (26 at most) and 1 cm in Fort-de-France. For the approximate harbors, tests between tide gauges give a median of 4 minutes and 5 cm, with gaps that can exceed 20 minutes in places. The weather (wind, pressure) is never taken into account.

### Transport

`transports: ["local"]`: the integration never uses the network, all its data ships in the image.

## Devices and features

| Feature                                   | Category / type              | Unit    |
| ----------------------------------------- | ---------------------------- | ------- |
| Water height                              | `level-sensor` / `decimal`   | m       |
| Tide (rising / falling)                   | `text` / `text`              | —       |
| Next tide (in words)                      | `text` / `text`              | —       |
| High tide in / Low tide in                | `duration` / `integer`       | minutes |
| Height of the next high / low tide        | `level-sensor` / `decimal`   | m       |
| Coefficient, highest coefficient tomorrow | `counter-sensor` / `integer` | —       |

One "Tide &lt;harbor&gt;" device per harbor, its external id built on the SHOM code of the harbor (`BREST`, `FORT-DE-FRANCE`). Coefficients only exist for the Channel and Atlantic harbors. Heights are above the chart datum.

## Scene triggers, actions and widgets

![The three widgets: tide of the day with its curve, next tides, coefficients (generated illustration, not a screenshot)](docs/assets/widgets.en.png)

**Widgets**: Tide of the day (water height, trend, next tide, coefficient, curve of the day with its high and low tides), Next tides (the next eight, dated, with their coefficient), Tide coefficients (two weeks as bars, peak and next spring tide). Common setting: the harbor (empty = the first one of the configuration).

**Triggers**:

- **Tide: high or low tide** — at the time of the tide or 15 min to 6 h before; filters harbor and tide type.
- **Tide: spring tide** — a high tide of coefficient ≥ 70 to 115, at its time or up to the day before; the following low tide is given (fishing on foot).

**Action**: get the next tide (high, low or the next one) of a harbor, with a summary ready for a message.

Examples:

- 1 h before high tide in Saint-Malo → send "High tide at 10:40 (10.49 m, coef. 56)" on Telegram.
- The day before a spring tide of coefficient ≥ 95 → tell the family the time of the low tide, for fishing on foot.
- At low tide → close the shutter of the pontoon (or any other device).

## Requirements

- Gladys Assistant **5.3.0** or newer (catalog keywords and countries of Gladys 5.3, widgets and scenes): older instances cannot install the integration.
- No Internet access, no account, no key.

## Installation

- **From the store**: Integrations → Marées France → Install.
- **From the repository URL**: Integrations → external integration → `https://github.com/William-De71/gladys-marees-france`.
- **Developer mode**: run `npm start` with the variables Gladys provides (see Development).

## Configuration

| Field                 | Default   | Role                                                                  |
| --------------------- | --------- | --------------------------------------------------------------------- |
| Harbor                | —         | The main harbor, in the list (type its first letters to jump to it)   |
| Other harbors         | —         | Up to four more, by name, separated by commas (`Saint-Malo, Roscoff`) |
| Language of the texts | automatic | Device names, text states and scene summaries                         |

Buttons: **Find a harbor** (checks a name), **Compute again**, **Diagnostic** (writes the state of the integration to the Logs tab, to attach to a bug report: Gladys does not pass `DEBUG` to the container).

## Usage

1. Pick a harbor, and possibly others by name.
2. **Discover**, then add the "Tide …" devices.
3. Add the widgets to a dashboard, and create scenes with the triggers and the action.

## Development

```bash
npm install
npm test                       # node --test, never touches the network
npm run lint                   # ESLint
npm run format:check           # Prettier
npx github:GladysAssistant/integration-store . --skip-image-check
node scripts/build-ports.mjs  # harbor data, from open data (see the script)
scripts/build-cover.sh         # cover.jpg from docs/assets/cover.svg
docs/illustrations/render.sh   # docs/assets/widgets.<language>.png
```

Locally, the SDK reads `GLADYS_HOST_API_URL`, `GLADYS_INTEGRATION_TOKEN` and `GLADYS_INTEGRATION_SELECTOR` (provided by Gladys in developer mode); `TZ` sets the timezone. `DEBUG=gladys-integration-sdk` shows the SDK logs.

The tests compare the local computation to official predictions recorded for Brest and Fort-de-France, and cover the 190 harbors, local days and daylight saving changes, devices (the fields the Discovery screen requires), scene events (once only, 10-minute grace delay), widgets (`validateWidgetContent`), manifest, four languages, release script, and the whole integration against the fake Gladys of the SDK. `test/structure.test.js` freezes every key users store, harbor codes included.

## Release process

![Release pipeline (illustration)](docs/assets/release-pipeline.svg)

Every merge on `main` runs the CI, then computes the version from the [Conventional Commits](https://www.conventionalcommits.org/) since the last tag: `feat` → minor, `fix` / `perf` → patch, `!` or `BREAKING CHANGE` → major (a minor while below 1.0.0); `docs`, `chore`, `ci`, `test`, `style`, `refactor`, `build` alone publish nothing. The changelog section is generated, the tag pushed, the multi-architecture image built, then `main` receives the release commit, the GitHub Release is created and a last job checks the public image, the store validator and the topic.

- The pull request title becomes the squash commit, then the changelog line: write it in English, for the user (`pr-title.yml` checks it). Never edit `CHANGELOG.md` by hand.
- 1.0.0 is a decision: Actions → Release → Run workflow with `release-as: 1.0.0`. `dry-run` shows the version and the notes without publishing anything.
- **Protected branch**: rulesets require a pull request on `main` and lock the `v*` tags; only the maintainer and deploy keys get through. The release pushes with the deploy key of the `release` environment (secret `RELEASE_DEPLOY_KEY`, `main` only): a run from another branch never gets it. `build.yml` and `github-release.yml` do not start on a tag: the release calls them, or run them by hand (Actions → Run workflow, with `version` for the image) to finish a release.
- After the first release, make the `ghcr.io` package public (Package settings → Change visibility), otherwise Gladys cannot download it.

## Troubleshooting

See [docs/en.md](docs/en.md#troubleshooting). Report problems with the versions of Gladys and of the integration, the harbor concerned and the output of the **Diagnostic** button (Logs tab).

## Contributing

Issues and pull requests welcome. Run `npm run format:check && npm run lint && npm test` before opening a pull request, and keep every external id and stored key unchanged (see [CLAUDE.md](CLAUDE.md)).

## Security

See [SECURITY.md](SECURITY.md): report vulnerabilities privately. The integration has no secret and no account; it only writes to `/data`.

## Screenshots to come

The images above are illustrations, not screenshots. Real screenshots will go to `docs/assets/screenshots/` (PNG, 1280 × 800): `configuration.png`, `discovery.png`, `device.png`, `scene.png`.

## License

[Apache License 2.0](LICENSE) — see also [NOTICE](NOTICE). Tide constants: TICON-4 (Hart-Davis, Dettmering, Seitz), CC BY 4.0. Reference levels: SHOM, Références Altimétriques Maritimes, Licence Ouverte 2.0. Thanks to the documentation and the SDK of Gladys, and to the neaps / slackwater project.
