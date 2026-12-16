// The local computation against the official predictions recorded in
// test/fixtures (SHOM, 8 days of October 2026).

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { createPredictor, mapHeight, alternate } from '../src/predictor.js';
import { PORTS } from '../src/ports.js';
import { DAY, MINUTE } from '../src/tides.js';
import { readTides, readLevels } from './helpers/shom-format.js';
import { FIXTURES, NOW, TIMEZONE } from './helpers/fixtures.js';

const predictor = createPredictor();
const portOf = (id) => PORTS.find((port) => port.id === id);
const predict = (id, now = NOW) => predictor.predict(portOf(id), { now, timezone: TIMEZONE });

/**
 * @description Pair each official tide with the nearest computed one.
 * @param {Array<object>} official - The official tides.
 * @param {Array<object>} computed - The computed tides.
 * @returns {Array<object>} `{ minutes, meters, coefficient }`, absolute errors.
 */
const errorsOf = (official, computed) =>
  official.map((tide) => {
    const nearest = computed
      .filter(({ type }) => type === tide.type)
      .reduce((a, b) => (Math.abs(b.at - tide.at) < Math.abs(a.at - tide.at) ? b : a));
    return {
      minutes: Math.abs(nearest.at - tide.at) / MINUTE,
      meters: Math.abs(nearest.height - tide.height),
      coefficient: Math.abs(nearest.coefficient - tide.coefficient),
    };
  });
const max = (errors, key) => Math.max(...errors.map((error) => error[key]));

test('Brest: every official tide, within 15 minutes, 10 cm and 2 coefficient points', () => {
  const official = readTides(FIXTURES.brestTides);
  const { tides, levels } = predict('BREST');
  assert.equal(tides.length, official.length);
  const errors = errorsOf(official, tides);
  assert.ok(max(errors, 'minutes') <= 15, `${max(errors, 'minutes')} min`);
  assert.ok(max(errors, 'meters') <= 0.1, `${max(errors, 'meters')} m`);
  // A low tide halfway between two high tides may take the other coefficient.
  const highs = errorsOf(
    official.filter(({ type }) => type === 'high'),
    tides,
  );
  assert.ok(max(highs, 'coefficient') <= 2, `${max(highs, 'coefficient')} points`);
  const curve = new Map(levels.map(({ at, height }) => [at, height]));
  for (const { at, height } of readLevels(FIXTURES.brestLevels)) {
    assert.ok(Math.abs(curve.get(at) - height) <= 0.1, new Date(at).toISOString());
  }
});

test('Fort-de-France: a tide of 30 cm, within half an hour and 5 cm; no coefficient', () => {
  const official = readTides(FIXTURES.fdfTides);
  const { tides, coefficients } = predict('FORT-DE-FRANCE');
  const errors = errorsOf(official, tides);
  assert.equal(tides.length, official.length);
  assert.ok(max(errors, 'minutes') <= 30 && max(errors, 'meters') <= 0.05);
  assert.ok(tides.every((tide) => tide.coefficient === null));
  assert.deepEqual(coefficients, []);
});

test('the same tide has the same instant whatever the day of the computation', () => {
  const [first, second] = [predict('SAINT-MALO'), predict('SAINT-MALO', NOW + DAY)];
  const common = second.tides.filter(({ at }) => at <= first.tides.at(-1).at);
  assert.ok(common.length > 20);
  for (const tide of common.slice(1)) {
    assert.deepEqual(
      first.tides.find(({ at }) => at === tide.at),
      tide,
    );
  }
});

test('the window: 8 days of tides, 3 of heights from yesterday, 15 of coefficients from today', () => {
  const { tides, levels, coefficients } = predict('BREST');
  const yesterday = Date.parse('2026-10-14T00:00:00Z');
  assert.ok(tides[0].at >= yesterday && tides.at(-1).at < yesterday + 8 * DAY);
  assert.equal(levels.length, 3 * 288);
  assert.equal(levels[0].at, yesterday);
  assert.equal(coefficients.length, 15);
  assert.equal(coefficients[0].day, '2026-10-15');
});

test('an approximate harbor follows its neighbor, shifted and scaled', () => {
  const port = portOf('ST-GILLES-CROIX-DE-VIE');
  assert.equal(port.approximate, "Les Sables d'Olonne");
  const derived = predict('ST-GILLES-CROIX-DE-VIE').tides;
  const source = predict('LES_SABLES-D_OLONNE').tides;
  assert.ok(derived.every(({ height }) => height > 0 && height < 6));
  for (const tide of derived.slice(2, -2)) {
    assert.ok(source.some(({ at }) => Math.abs(at + port.shift * MINUTE - tide.at) <= MINUTE));
  }
});

test('every harbor is predicted: alternating tides, plausible heights and coefficients', () => {
  for (const port of PORTS) {
    const { tides, levels } = predict(port.id);
    assert.ok(tides.length >= 10, port.id);
    assert.ok(
      tides.every((tide, i) => i === 0 || tide.type !== tides[i - 1].type),
      `${port.id}: high and low alternate`,
    );
    // The curve of a shifted harbor may start a few minutes into the first day.
    assert.ok(levels.length >= 3 * 288 - 1 && levels.length <= 3 * 288, port.id);
    for (const { height } of levels) {
      assert.ok(height > -1 && height < 15, `${port.id}: ${height}`);
    }
    for (const { coefficient } of tides) {
      assert.equal(coefficient !== null, port.coefficient, port.id);
      assert.ok(coefficient === null || (coefficient >= 20 && coefficient <= 120), port.id);
    }
  }
});

test('heights are carried over between the reference levels, and beyond them', () => {
  assert.equal(mapHeight(2, [1, 3, 5], [1.5, 4.5, 5]), 3);
  assert.equal(mapHeight(4, [1, 3, 5], [1.5, 4.5, 5]), 4.75);
  assert.equal(mapHeight(0, [1, 3, 5], [1.5, 4.5, 5]), 0);
});

test('two extremes of the same type in a row: the more marked one is kept', () => {
  const extreme = (at, level, high) => ({ at, level, high });
  assert.deepEqual(
    alternate([
      extreme(1, 0.6, true),
      extreme(2, 0.5, true),
      extreme(3, 0.4, false),
      extreme(4, 0.3, false),
      extreme(5, 0.7, true),
    ]).map(({ at }) => at),
    [1, 4, 5],
  );
});
