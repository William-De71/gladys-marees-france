# CLAUDE.md

Project rules for coding assistants (Claude Code reads this file) and for human
contributors.

## What this is

A Gladys Assistant **external integration** for the tides of French harbors:
a Node.js service (Node 22+, ESM, no build step) that runs in its own
sandboxed Docker container and talks to Gladys through
[`@gladysassistant/integration-sdk`](https://github.com/GladysAssistant/integration-sdk-js),
which is, with the harmonic engine `@neaps/tide-predictor` (MIT), its only
runtime dependency. The tides are computed locally from open data shipped in
`src/` (see NOTICE). Up to 0.2.0 they were downloaded from the SHOM website,
which closed that access in November 2026. Transport: local only.

## Commands

```bash
npm install
npm test                                  # node --test, the built-in runner
node --test test/tides.test.js            # one file
DEBUG=gladys-integration-sdk npm test     # with the SDK debug logs
npm run lint                              # ESLint
npm run format:check                      # Prettier, as the CI runs it
npm run format                            # Prettier, fix in place
npx github:GladysAssistant/integration-store . --skip-image-check   # store checks
node scripts/build-ports.mjs <db> <csv>   # harbor data + the `port` select (see the script)
scripts/build-cover.sh                    # cover.jpg from docs/assets/cover.svg
docs/illustrations/render.sh              # docs/assets/widgets.<lang>.png
node .github/scripts/release.mjs next     # the version the next release would get
```

## Architecture

```
index.js                SDK wiring only (new GladysIntegration + createApp)
src/app.js              every handler, the minute timer, the daily computation
src/predictor.js        local predictions: tides, heights, coefficients
src/stations.json       tide gauges: constants and mean level (generated)
src/ports.js            harbor list, display names, search and resolution
src/ports.json          harbors and how each one is predicted (generated)
src/removed-ports.json  harbors of the former SHOM list without open data (generated)
src/tides.js            pure tide computations: interpolate, next tide, local days
src/time.js             timezone helpers (Intl), the TZ given by the supervisor
src/store.js            JSON files under /data (fired events)
src/device.js           one device per harbor, its features and states
src/events.js           scene trigger events and scene action outputs
src/widgets.js          tide of the day, next tides, coefficients
src/config.js           configuration (harbor select, other harbors, language)
src/i18n.js             runtime texts, en / fr / de / es
gladys-assistant-integration.json   manifest (the `port` options are generated)
docs/{en,fr,de,es}.md   user documentation, re-hosted by the store
docs/illustrations/     generated widget images (render.sh, gen.mjs, render.js)
test/fixtures/          official predictions (Brest, Fort-de-France) and the baseline
.github/scripts/release.mjs         version, changelog, bump (tested in test/)
```

## Rules

- **External ids are forever**, and so is every key users store: the device
  external id is the SHOM harbor code (`BREST`), never a name; feature keys,
  `category` / `type` / `unit` / `min` / `max` / `step`; the keys of
  `config_schema`, the option values of the `port` select (harbor codes),
  `actions`, the widgets and their settings, scene triggers (fields, option
  values, variables) and scene actions (fields, outputs).
  `test/structure.test.js` compares them to
  `test/fixtures/discovery.baseline.json`: never update the baseline to make a
  test pass without a documented migration.
- **Never call the SHOM website.** Its service is protected by a challenge since
  November 2026 and its predictions are under a paid licence: do not port the
  workaround of other projects. Only use data under an open licence, and keep
  its attribution in NOTICE.
- **Harbor data is generated**: never edit `src/ports.json`,
  `src/removed-ports.json` or `src/stations.json` by hand. A harbor that can no
  longer be predicted moves to the removed list, it never disappears: the status
  and its widgets tell the users who had chosen it.
- **A tide keeps its instant**: predictions are computed by whole UTC days, so
  that a scene event already fired is recognized the next day. Keep it so.
- **Not official**: the widgets and the docs say that the predictions are not
  for navigation, and which harbors are approximate (≈).
- **Category / type pairs** come from the SDK constants and have an icon in
  the Gladys front (`test/devices.test.js` lists them). `should_poll` stays
  false: the integration's own minute timer publishes the states (the water
  height on 5-minute steps, as it is computed).
- **Scene events**: one event per tide and per offset (and per coefficient
  threshold for spring tides), since trigger filters compare by equality; the
  `minutes_before` and `min_coefficient` filters stay required. An event is
  fired once (kept in `/data/fired.json`), and dropped when missed by more
  than 10 minutes. Never fire one as a consequence of a scene action.
- **The container rootfs is read-only.** Write only under `/data`.
- **Four languages.** Every user-facing text (manifest, runtime messages in
  `src/i18n.js`, `docs/*.md`, README) exists in English, French, German and
  Spanish, except the harbor names of the `port` select (proper nouns, `en`
  label only, to keep the manifest small). `test/i18n.test.js` checks it.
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
  90 KB (the store refuses 100 KB: the harbor options weigh about 15 KB). A
  field older cores do not know needs a higher `gladys_version` minimum (see
  `src/constants.js` of the integration-store): a widget button with a form or
  a `houses` source would need 5.2.0. Transport: `["local"]`.
- **Forum drafts** (`.github/forum-*.md`) are never committed.
- **Style.** Prettier formats, ESLint catches mistakes. Comments explain why,
  in English. Tests never touch the network.
