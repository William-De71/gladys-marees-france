// -----------------------------------------------------------------------------
// Local tide predictions: no network, everything comes from open data shipped
// with the code (built by scripts/build-ports.mjs):
//   - src/stations.json   harmonic constants of the tide gauges (TICON-4,
//                         CC BY 4.0) and their mean level above the chart
//                         datum (SHOM, Références Altimétriques Maritimes,
//                         Licence Ouverte 2.0);
//   - src/ports.json      the harbors: the gauge each one uses and, for a
//                         harbor without a gauge (`approximate`), the time
//                         shift and the reference levels that carry the tide
//                         of the neighboring gauge over to it.
//
// The coefficient follows its definition: the height of the semi-diurnal high
// tide of Brest above the mean level, over the unit of height of Brest
// (3.05 m), in hundredths.
//
// Predictions are computed one UTC day at a time, always over the same
// bounds: the instant of a tide identifies the scene events already fired, so
// it must not move when the window of the computation does.
// -----------------------------------------------------------------------------

import { readFileSync } from 'node:fs';
import { createTidePredictor } from '@neaps/tide-predictor';
import { TIDE_TYPES, MINUTE, HOUR, DAY, pairLowTides } from './tides.js';
import { localDay } from './time.js';

const STATIONS = JSON.parse(readFileSync(new URL('./stations.json', import.meta.url), 'utf8'));
const BREST = 'brest-822-fra-uhslc_fd';
const BREST_UNIT_M = 3.05;
const M2_PERIOD_MS = 12.4206012 * HOUR;
const LEVEL_STEP_S = 300;
// Margin around a day, so that a tide close to midnight is found whole.
const MARGIN_MS = 6 * HOUR;
// The semi-diurnal constituents, the only ones the coefficient counts.
const SEMI_DIURNAL = new Set(
  'M2 N2 S2 K2 2N2 T2 L2 R2 EP2 MU2 NU2 LAMBDA2 MKS2 MA2 MB2 3L2 3N2 2SM2'.split(' '),
);

const round2 = (value) => Math.round(value * 100) / 100;
const startOfUtcDay = (at) => Math.floor(at / DAY) * DAY;

/**
 * @description Carry a height from a gauge to a neighboring harbor: linear
 * between the characteristic levels the SHOM publishes for both.
 * @param {number} height - The height at the gauge.
 * @param {Array<number>} from - The levels of the gauge, ascending.
 * @param {Array<number>} to - The same levels at the harbor.
 * @returns {number} The height at the harbor.
 * @example
 * mapHeight(2, [1, 3], [1.5, 4.5]); // -> 3
 */
function mapHeight(height, from, to) {
  let i = 0;
  while (i < from.length - 2 && height > from[i + 1]) {
    i += 1;
  }
  return to[i] + ((height - from[i]) * (to[i + 1] - to[i])) / (from[i + 1] - from[i]);
}

/**
 * @description Make high and low tides alternate. Where the tide is a few
 * centimetres (Mediterranean, Caribbean), the engine skips the faint extreme
 * between two others of the same type: the more marked of the two is kept.
 * @param {Array<{ at: number, level: number, high: boolean }>} list - The extremes.
 * @returns {Array<object>} The extremes, alternating.
 */
function alternate(list) {
  const kept = [];
  for (const extreme of list) {
    const last = kept.at(-1);
    if (last?.high !== extreme.high) {
      kept.push(extreme);
    } else if (extreme.high === extreme.level > last.level) {
      kept[kept.length - 1] = extreme;
    }
  }
  return kept;
}

/**
 * @description Create the predictor.
 * @param {object} [stations] - The gauges, by id.
 * @returns {{ predict: Function }} The predictor.
 * @example
 * createPredictor().predict(port, { now: Date.now(), timezone: 'Europe/Paris' });
 */
function createPredictor(stations = STATIONS) {
  const engines = new Map();

  /**
   * @description The engine of a gauge (kept: building one is the slow part).
   * @param {string} id - The gauge.
   * @param {boolean} [semiDiurnal] - Only the semi-diurnal constituents, around 0.
   * @returns {object} The engine.
   */
  function engineOf(id, semiDiurnal = false) {
    const key = `${id}:${semiDiurnal}`;
    if (!engines.has(key)) {
      const station = stations[id];
      if (!station) {
        throw new Error(`Unknown tide gauge ${id}`);
      }
      const constituents = station.constituents
        .filter(([name]) => !semiDiurnal || SEMI_DIURNAL.has(name))
        .map(([name, amplitude, phase]) => ({ name, amplitude, phase }));
      engines.set(
        key,
        createTidePredictor(constituents, { offset: semiDiurnal ? 0 : station.level }),
      );
    }
    return engines.get(key);
  }

  /**
   * @description The extremes of whole UTC days at a gauge.
   * @param {object} engine - The engine.
   * @param {number} from - Start of the first day (ms).
   * @param {number} to - End of the last day (ms).
   * @returns {Array<{ at: number, level: number, high: boolean }>} The extremes.
   */
  function extremes(engine, from, to) {
    const found = [];
    for (let day = from; day < to; day += DAY) {
      for (const { time, level, high } of engine.getExtremesPrediction({
        start: new Date(day - MARGIN_MS),
        end: new Date(day + DAY + MARGIN_MS),
      })) {
        const at = time.getTime();
        if (at >= day && at < day + DAY) {
          found.push({ at, level, high });
        }
      }
    }
    return found;
  }

  const m2Phase = (id) => stations[id].constituents.find(([name]) => name === 'M2')[2];

  /**
   * @description How long after Brest the same tide reaches a harbor: from 2
   * hours before (Bay of Biscay) to 10 hours after (Dunkirk).
   * @param {object} port - The harbor.
   * @returns {number} The delay (ms).
   */
  function delayFromBrest(port) {
    const phase = (m2Phase(port.station) - m2Phase(BREST)) / 360;
    const delay = phase * M2_PERIOD_MS + (port.shift ?? 0) * MINUTE + 2 * HOUR;
    return (((delay % M2_PERIOD_MS) + M2_PERIOD_MS) % M2_PERIOD_MS) - 2 * HOUR;
  }

  /**
   * @description The high and low tides of a harbor over whole UTC days.
   * @param {object} port - The harbor.
   * @param {number} from - Start of the first day (ms).
   * @param {number} to - End of the last day (ms).
   * @returns {Array<object>} The tides, as tides.js uses them.
   */
  function tidesOf(port, from, to) {
    const shift = (port.shift ?? 0) * MINUTE;
    const tides = alternate(extremes(engineOf(port.station), from - 2 * DAY, to + DAY))
      .map(({ at, level, high }) => ({
        type: high ? TIDE_TYPES.HIGH : TIDE_TYPES.LOW,
        at: Math.round((at + shift) / MINUTE) * MINUTE,
        height: round2(port.levels ? mapHeight(level, ...port.levels) : level),
        coefficient: null,
      }))
      .filter((tide) => tide.at >= from && tide.at < to);
    if (port.coefficient) {
      const delay = delayFromBrest(port);
      const brest = extremes(engineOf(BREST, true), from - DAY, to + DAY).filter((e) => e.high);
      for (const tide of tides.filter(({ type }) => type === TIDE_TYPES.HIGH)) {
        const origin = tide.at - delay;
        const nearest = brest.reduce((best, high) =>
          Math.abs(high.at - origin) < Math.abs(best.at - origin) ? high : best,
        );
        tide.coefficient = Math.round((nearest.level / BREST_UNIT_M) * 100);
      }
      pairLowTides(tides);
    }
    return tides;
  }

  /**
   * @description The water heights of a harbor, every 5 minutes.
   * @param {object} port - The harbor.
   * @param {number} from - Start of the first UTC day (ms).
   * @param {number} to - End of the last UTC day (ms).
   * @returns {Array<{ at: number, height: number }>} The heights.
   */
  function levelsOf(port, from, to) {
    const shift = (port.shift ?? 0) * MINUTE;
    return engineOf(port.station)
      .getTimelinePrediction({
        start: new Date(from - shift),
        end: new Date(to - shift),
        timeFidelity: LEVEL_STEP_S,
      })
      .map(({ time, level }) => ({
        at: time.getTime() + shift,
        height: round2(port.levels ? mapHeight(level, ...port.levels) : level),
      }))
      .filter(({ at }) => at >= from && at < to);
  }

  return {
    /**
     * @description The tide data of a harbor: the tides of 8 days and the
     * water heights of 3 days from yesterday, the coefficients of the coming
     * two weeks.
     * @param {object} port - The harbor (ports.js).
     * @param {object} options - Options.
     * @param {number} options.now - Now (ms).
     * @param {string} options.timezone - Timezone of Gladys.
     * @returns {{ tides: Array, levels: Array, coefficients: Array }} The data.
     */
    predict(port, { now, timezone }) {
      const from = startOfUtcDay(now) - DAY;
      const all = tidesOf(port, from, from + 18 * DAY);
      const days = new Map();
      for (const tide of all) {
        if (tide.type === TIDE_TYPES.HIGH && tide.coefficient !== null) {
          const day = localDay(new Date(tide.at), timezone);
          days.set(day, [...(days.get(day) ?? []), tide.coefficient]);
        }
      }
      const today = localDay(new Date(now), timezone);
      return {
        tides: all.filter((tide) => tide.at < from + 8 * DAY),
        levels: levelsOf(port, from, from + 3 * DAY),
        coefficients: [...days]
          .filter(([day]) => day >= today)
          .slice(0, 15)
          .map(([day, coefficients]) => ({ day, coefficients, max: Math.max(...coefficients) })),
      };
    },
  };
}

export { STATIONS, BREST, mapHeight, alternate, createPredictor };
