#!/usr/bin/env node
// Build the harbor data of the integration from open data:
//   - src/stations.json       the tide gauges in use: harmonic constants, mean level;
//   - src/ports.json          the harbors that can be predicted, and how;
//   - src/removed-ports.json  the harbors of the former SHOM list that cannot;
//   - the options of the `port` select of the manifest (value = harbor code,
//     label = harbor name, a proper noun: `en` only, to keep the file small).
//
// Usage: node scripts/build-ports.mjs <slackwater-database> <RAM.csv>
//   <slackwater-database>  a checkout of github.com/openwatersio/slackwater-database
//                          (TICON-4 as JSON, with a review of each gauge);
//   <RAM.csv>              "Références Altimétriques Maritimes" of the SHOM, from
//                          https://www.data.gouv.fr/datasets/references-altimetriques-maritimes
//
// The harbor codes are the ones users stored since 0.1.0: the list of harbors
// is the one already in src/ (kept and removed), never a new one.
//
// A gauge is used when it is under CC BY 4.0 (some are non-commercial: left
// out), accepted by the database, and agrees with the SHOM reference levels of
// its site (highest and lowest tides, mean time of high tide). A harbor within
// 3 km of one is computed directly. Another one is derived from a neighboring
// gauge when the two tides are close enough; leave-one-out tests between
// gauges set the limits below (median error: 4 minutes, 5 cm).

import { readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { createTidePredictor } from '@neaps/tide-predictor';
import { optionLabel } from '../src/ports.js';

const DIRECT_KM = 3;
const MAX_KM = 45;
const MAX_SHIFT_MIN = 45;
const MAX_SHAPE = 0.1;
const MAX_LEVEL_ERROR_M = 0.35;
const MAX_TIME_ERROR_MIN = 8;
const M2_HOURS = 12.4206012;
const LEVELS = ['PBMA', 'BMVE', 'BMME', 'NM', 'PMME', 'PMVE', 'PHMA'];

const [database, ramFile] = process.argv.slice(2);
if (!database || !ramFile) {
  throw new Error('Usage: node scripts/build-ports.mjs <slackwater-database> <RAM.csv>');
}
const root = new URL('../', import.meta.url);
const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'));
const number = (text) => (text?.trim() ? Number(text.replace(',', '.')) : null);
const distance = (a, b) =>
  Math.hypot((a.lat - b.lat) * 111.2, (a.lon - b.lon) * 111.2 * Math.cos((a.lat * Math.PI) / 180));
const nearest = (point, list) => {
  const [first] = list
    .map((item) => ({ item, km: distance(point, item) }))
    .sort((a, b) => a.km - b.km);
  return first ?? { item: null, km: Infinity };
};
const hours = (delta) =>
  ((((delta + M2_HOURS / 2) % M2_HOURS) + M2_HOURS) % M2_HOURS) - M2_HOURS / 2;

// --- The reference levels of the SHOM ------------------------------------------------
const [header, ...rows] = readFileSync(ramFile, 'utf8')
  .trim()
  .split(/\r?\n/)
  .map((line) => line.split('\t'));
const sites = rows
  .map((row) => Object.fromEntries(header.map((key, i) => [key, row[i]])))
  .map((row) => ({
    name: row.SITE.trim(),
    lat: number(row.LATITUDE),
    lon: number(row.LONGITUDE),
    time: number(row.ET),
    ...Object.fromEntries(LEVELS.map((key) => [key, number(row[key])])),
  }));
const isComplete = (site) =>
  ['time', 'BMVE', 'BMME', 'NM', 'PMME', 'PMVE'].every((key) => site[key] !== null);

// --- The tide gauges -----------------------------------------------------------------
const accepted = new Set();
const reviews = join(database, 'stations/tide/fr');
for (const file of readdirSync(reviews)) {
  const text = readFileSync(join(reviews, file), 'utf8');
  for (const [, id, block] of text.matchAll(/ticon\/([\w.-]+):\n([\s\S]*?)(?=\n {4}\S|$)/g)) {
    if (block.includes('accepted: true')) {
      accepted.add(id);
    }
  }
}

/**
 * @description Why a gauge disagrees with the SHOM reference of its site.
 * @param {object} gauge - The gauge.
 * @returns {string|null} The reason, null when it agrees.
 */
function disagreement({ constituents, site }) {
  const engine = createTidePredictor(constituents, { offset: site.NM });
  let [highest, lowest] = [-Infinity, Infinity];
  // 19 years: a whole cycle of the lunar nodes.
  for (let year = 2020; year < 2039; year += 1) {
    for (const { level } of engine.getExtremesPrediction({
      start: new Date(Date.UTC(year, 0, 1)),
      end: new Date(Date.UTC(year + 1, 0, 1)),
    })) {
      highest = Math.max(highest, level);
      lowest = Math.min(lowest, level);
    }
  }
  const m2 = constituents.find(({ name }) => name === 'M2');
  const errors = {
    highest: site.PHMA === null ? 0 : highest - site.PHMA,
    lowest: site.PBMA === null ? 0 : lowest - site.PBMA,
  };
  const minutes = site.time === null ? 0 : hours((m2.phase / 360) * M2_HOURS - site.time) * 60;
  return Math.abs(errors.highest) > MAX_LEVEL_ERROR_M ||
    Math.abs(errors.lowest) > MAX_LEVEL_ERROR_M ||
    Math.abs(minutes) > MAX_TIME_ERROR_MIN
    ? `${errors.highest.toFixed(2)} m, ${errors.lowest.toFixed(2)} m, ${minutes.toFixed(0)} min`
    : null;
}

const gauges = [];
for (const id of accepted) {
  const raw = readJson(join(database, 'data/ticon', `${id}.json`));
  const point = { lat: raw.latitude, lon: raw.longitude };
  const { item: site, km } = nearest(point, sites);
  if (raw.license.type !== 'cc-by-4.0' || km >= DIRECT_KM || site.NM === null) {
    continue;
  }
  const gauge = { id, ...point, site, constituents: raw.harmonic_constituents };
  const reason = disagreement(gauge);
  if (reason) {
    console.log(`Gauge left out: ${id} (${reason})`);
    continue;
  }
  gauges.push(gauge);
}

// --- The harbors ---------------------------------------------------------------------
const shape = (a, b) => {
  const ratio = (site, key) => (site[key] - site.NM) / (site.PMVE - site.BMVE);
  return ['BMVE', 'BMME', 'PMME', 'PMVE'].reduce(
    (sum, key) => sum + Math.abs(ratio(a, key) - ratio(b, key)),
    0,
  );
};
const references = gauges.filter(
  ({ site, constituents }) =>
    isComplete(site) && constituents.find(({ name }) => name === 'M2').amplitude > 1,
);

/**
 * @description How to predict a harbor.
 * @param {object} port - The harbor.
 * @returns {object|null} `{ station }`, plus `{ approximate, shift, levels }`
 * when derived; null when no gauge fits.
 */
function methodOf(port) {
  const direct = nearest(port, gauges);
  if (direct.km < DIRECT_KM) {
    return { station: direct.item.id };
  }
  const { item: site, km } = nearest(port, sites.filter(isComplete));
  if (km >= DIRECT_KM) {
    return null;
  }
  const [best] = references
    .map((gauge) => ({
      gauge,
      km: distance(site, gauge),
      shift: hours(site.time - gauge.site.time) * 60,
      shape: shape(site, gauge.site),
    }))
    .filter((c) => c.km <= MAX_KM && Math.abs(c.shift) <= MAX_SHIFT_MIN && c.shape <= MAX_SHAPE)
    .map((c) => ({ ...c, score: c.km / 40 + Math.abs(c.shift) / 30 + c.shape * 10 }))
    .sort((a, b) => a.score - b.score);
  if (!best) {
    return null;
  }
  const keys = LEVELS.filter((key) => site[key] !== null && best.gauge.site[key] !== null);
  const ascending = (list) => list.every((value, i) => i === 0 || value > list[i - 1]);
  if (![site, best.gauge.site].every((s) => ascending(keys.map((key) => s[key])))) {
    // A river mouth that dries out: its low tide does not follow the sea.
    return null;
  }
  return {
    station: best.gauge.id,
    approximate: best.gauge.site.name,
    shift: Math.round(best.shift),
    levels: [keys.map((key) => best.gauge.site[key]), keys.map((key) => site[key])],
  };
}

const removedUrl = new URL('src/removed-ports.json', root);
const known = [
  ...readJson(new URL('src/ports.json', root)),
  ...(existsSync(removedUrl) ? readJson(removedUrl) : []),
].map(({ id, name, territory, lat, lon, coefficient }) => ({
  id,
  name,
  territory,
  lat,
  lon,
  coefficient,
}));
known.sort((a, b) => a.name.localeCompare(b.name, 'fr') || a.id.localeCompare(b.id));
const ports = [];
const removed = [];
for (const port of known) {
  const method = methodOf(port);
  if (method) {
    ports.push({ ...port, ...method });
  } else {
    removed.push(port);
  }
}
if (ports.length < 100) {
  throw new Error(`Only ${ports.length} harbors: refusing to write a truncated list`);
}

// --- Files ---------------------------------------------------------------------------
// One entry per line: a readable diff.
const line = (value) => `  ${JSON.stringify(value)}`;
const list = (values) => `[\n${values.map(line).join(',\n')}\n]\n`;
writeFileSync(new URL('src/ports.json', root), list(ports));
writeFileSync(removedUrl, list(removed));
const used = new Set([...ports.map((port) => port.station), 'brest-822-fra-uhslc_fd']);
writeFileSync(
  new URL('src/stations.json', root),
  `{\n${gauges
    .filter(({ id }) => used.has(id))
    .sort((a, b) => a.id.localeCompare(b.id))
    .map(
      ({ id, site, constituents }) =>
        `  ${JSON.stringify(id)}: ${JSON.stringify({
          name: site.name,
          level: site.NM,
          constituents: constituents.map(({ name, amplitude, phase }) => [
            name,
            Number(amplitude.toFixed(4)),
            Number(phase.toFixed(2)),
          ]),
        })}`,
    )
    .join(',\n')}\n}\n`,
);

const manifestUrl = new URL('gladys-assistant-integration.json', root);
const manifest = readJson(manifestUrl);
manifest.config_schema.find((field) => field.key === 'port').options = ports.map((port) => ({
  value: port.id,
  label: { en: optionLabel(port) },
}));
// Compact options, as Prettier keeps them: the store refuses a large manifest.
const MARKER = '__PORT_OPTIONS__';
const { options } = manifest.config_schema.find((field) => field.key === 'port');
manifest.config_schema.find((field) => field.key === 'port').options = MARKER;
const compact = options
  .map(
    (o) =>
      `{ "value": ${JSON.stringify(o.value)}, "label": { "en": ${JSON.stringify(o.label.en)} } }`,
  )
  .join(',\n');
writeFileSync(
  manifestUrl,
  `${JSON.stringify(manifest, null, 2).replace(`"${MARKER}"`, () => `[\n${compact}\n]`)}\n`,
);
execFileSync('npx', ['prettier', '--write', 'gladys-assistant-integration.json'], {
  cwd: root,
  stdio: 'inherit',
});
const derived = ports.filter((port) => port.approximate).length;
console.log(
  `${ports.length} harbors (${ports.length - derived} direct, ${derived} approximate), ${removed.length} removed, ${used.size} gauges`,
);
