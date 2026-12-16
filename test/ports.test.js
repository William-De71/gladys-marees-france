import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
  PORTS,
  REMOVED_PORTS,
  optionLabel,
  removedPort,
  displayName,
  searchPorts,
  resolvePort,
  normalize,
} from '../src/ports.js';
import { STATIONS } from '../src/predictor.js';

const manifest = JSON.parse(
  readFileSync(new URL('../gladys-assistant-integration.json', import.meta.url), 'utf8'),
);

test('every harbor has its gauge; the approximate ones have what carries the tide over', () => {
  const approximate = PORTS.filter((port) => port.approximate);
  assert.ok(approximate.length > 50 && approximate.length < PORTS.length);
  for (const port of PORTS) {
    const station = STATIONS[port.station];
    assert.ok(station, port.id);
    assert.ok(Number.isFinite(station.level) && station.constituents.length >= 30, port.station);
    assert.equal(Boolean(port.approximate), Boolean(port.levels), port.id);
    for (const levels of port.levels ?? []) {
      assert.ok(levels.length >= 5, port.id);
      assert.deepEqual(
        levels,
        [...levels].sort((a, b) => a - b),
        `${port.id}: ascending`,
      );
    }
    assert.ok(Math.abs(port.shift ?? 0) <= 45, port.id);
  }
  assert.equal(
    displayName(PORTS.find((p) => p.id === 'FORT-DE-FRANCE')),
    'Fort-de-France (Martinique)',
  );
  assert.equal(optionLabel(PORTS.find((p) => p.id === 'SAINT-MALO')), 'Saint-Malo');
  assert.equal(
    optionLabel(PORTS.find((p) => p.id === 'ST-GILLES-CROIX-DE-VIE')),
    'Saint-Gilles-Croix-de-Vie ≈',
  );
});

test('removed harbors: known by code or name, never in the list too', () => {
  assert.equal(removedPort('AGADIR').name, 'Agadir');
  assert.equal(removedPort('vannes').id, REMOVED_PORTS.find((p) => p.name === 'Vannes').id);
  assert.equal(removedPort('BREST'), null);
  assert.equal(removedPort('Atlantis'), null);
  const ids = new Set(PORTS.map((port) => port.id));
  assert.ok(REMOVED_PORTS.every((port) => !ids.has(port.id)));
});

test('search: accents, case, "St" and codes', () => {
  assert.equal(normalize("L'Aber-Benoît"), 'l aber benoit');
  assert.equal(searchPorts(PORTS, 'st malo')[0].id, 'SAINT-MALO');
  assert.equal(searchPorts(PORTS, 'BREST')[0].id, 'BREST');
  assert.equal(searchPorts(PORTS, 'aber benoit')[0].id, 'ABER_BENOIT_MEAN_RENEAT');
  assert.ok(searchPorts(PORTS, 'saint').length > 5);
  assert.ok(searchPorts(PORTS, 'saint').length <= 15);
  assert.deepEqual(searchPorts(PORTS, '  '), []);
  assert.deepEqual(searchPorts(PORTS, 'zzzz'), []);
});

test('resolve: a code, an exact name, a single candidate; ambiguous names give candidates', () => {
  assert.equal(resolvePort(PORTS, 'BREST').port.id, 'BREST');
  assert.equal(resolvePort(PORTS, 'brest').port.id, 'BREST');
  assert.equal(resolvePort(PORTS, 'Saint-Malo').port.id, 'SAINT-MALO');
  // The mark of an approximate harbor, copied from a search result, is ignored.
  assert.equal(resolvePort(PORTS, 'Cancale ≈').port.id, resolvePort(PORTS, 'Cancale').port.id);
  assert.equal(resolvePort(PORTS, 'Fort-de-France').port.id, 'FORT-DE-FRANCE');
  const ambiguous = resolvePort(PORTS, 'Saint');
  assert.equal(ambiguous.port, null);
  assert.ok(ambiguous.candidates.length > 1);
  assert.deepEqual(resolvePort(PORTS, 'Atlantis'), { port: null, candidates: [] });
});

test('the built-in list and the select of the manifest are the same harbors', () => {
  assert.ok(PORTS.length > 150);
  const options = manifest.config_schema.find((field) => field.key === 'port').options;
  assert.deepEqual(
    options.map((option) => option.value),
    PORTS.map((port) => port.id),
  );
  assert.deepEqual(
    options.map((option) => option.label.en),
    PORTS.map(optionLabel),
  );
  assert.equal(new Set(options.map((option) => option.label.en)).size, options.length);
});
