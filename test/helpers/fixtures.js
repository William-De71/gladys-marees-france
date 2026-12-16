// Official predictions of the SHOM, recorded on 2026-10-16 (Brest and
// Fort-de-France, UTC days from 2026-10-14): the reference the local
// computation is compared to, and a stable input for the other modules.

import { readFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { readTides, readLevels, readCoefficients } from './shom-format.js';

const read = (name) =>
  JSON.parse(readFileSync(new URL(`../fixtures/${name}`, import.meta.url), 'utf8'));

// Brest, 2026-10-15: low tide 12:35 UTC (2.13 m), high tide 18:22 UTC (6.07 m, coef. 62).
const NOW = Date.parse('2026-10-15T16:00:00Z');
const MINUTE = 60000;
const TIMEZONE = 'Europe/Paris';
const FIXTURES = {
  brestTides: read('brest.hlt.json'),
  brestLevels: read('brest.wl.json'),
  brestCoefficients: read('brest.coeff.json'),
  fdfTides: read('fort-de-france.hlt.json'),
};

const silent = { info() {}, warn() {}, error() {}, debug() {} };

/**
 * @description A temporary data directory.
 * @returns {string} The path.
 */
const dataDir = () => mkdtempSync(join(tmpdir(), 'marees-'));

/**
 * @description A predictor that serves the recorded predictions (Brest, and
 * the tides of Fort-de-France for every other harbor), with a switch to fail.
 * @returns {object} The predictor, with `calls` and `fail` (an error to throw).
 */
function fakePredictor() {
  const predictor = {
    calls: [],
    fail: null,
    predict(port) {
      predictor.calls.push(port.id);
      if (predictor.fail) {
        throw predictor.fail;
      }
      return port.id === 'BREST'
        ? {
            tides: readTides(FIXTURES.brestTides),
            levels: readLevels(FIXTURES.brestLevels),
            coefficients: readCoefficients(FIXTURES.brestCoefficients, '2026-10-15'),
          }
        : { tides: readTides(FIXTURES.fdfTides), levels: [], coefficients: [] };
    },
  };
  return predictor;
}

const fakeGladys = {
  externalIds: (type, id) => ({
    device: `ext:test-integration:${type}:${id}`,
    feature: (key) => `ext:test-integration:${type}:${id}:${key}`,
  }),
};

export { NOW, MINUTE, TIMEZONE, FIXTURES, silent, dataDir, fakePredictor, fakeGladys };
