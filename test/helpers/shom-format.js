// Readers of the SHOM answers recorded in test/fixtures: the official
// predictions the local computation is compared to. Only the tests use them.

import { TIDE_TYPES, DAY, utcInstant, pairLowTides } from '../../src/tides.js';

/**
 * @description A number of the SHOM ("6.39"), null for "---" and garbage.
 * @param {unknown} raw - The raw value.
 * @returns {number|null} The number.
 */
function readNumber(raw) {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? raw : null;
  }
  if (typeof raw !== 'string' || !/^-?\d+(\.\d+)?$/.test(raw.trim())) {
    return null;
  }
  return Number(raw.trim());
}

/**
 * @description The high and low tides of an hlt answer (utc=0), sorted. A
 * low tide takes the coefficient of the nearest high tide (the tidal range it
 * belongs to): that is what a "low tide with a coefficient of 95" means to
 * someone fishing on foot.
 * @param {object} json - `{ "YYYY-MM-DD": [["tide.high", "HH:MM", "6.39", "68"], ...] }`.
 * @returns {Array<{ type: string, at: number, height: number, coefficient: number|null }>} The tides.
 * @example
 * readTides(await shom.tides('BREST', '2026-10-14'));
 */
function readTides(json) {
  const tides = [];
  for (const [day, entries] of Object.entries(json ?? {})) {
    if (!Array.isArray(entries)) {
      continue;
    }
    for (const entry of entries) {
      if (!Array.isArray(entry)) {
        continue;
      }
      const [kind, time, height, coefficient] = entry;
      const type =
        kind === 'tide.high' ? TIDE_TYPES.HIGH : kind === 'tide.low' ? TIDE_TYPES.LOW : null;
      const at = utcInstant(day, time);
      const meters = readNumber(height);
      if (!type || at === null || meters === null) {
        continue;
      }
      const coef = readNumber(coefficient);
      tides.push({
        type,
        at,
        height: meters,
        coefficient: type === TIDE_TYPES.HIGH && coef !== null ? Math.round(coef) : null,
      });
    }
  }
  tides.sort((a, b) => a.at - b.at);
  const deduped = tides.filter((tide, i) => i === 0 || tide.at !== tides[i - 1].at);
  return pairLowTides(deduped);
}

/**
 * @description The water heights of a wl answer (utc=0), sorted.
 * @param {object} json - `{ "YYYY-MM-DD": [["HH:MM:SS", 3.2], ...] }`.
 * @returns {Array<{ at: number, height: number }>} The heights.
 */
function readLevels(json) {
  const levels = [];
  for (const [day, entries] of Object.entries(json ?? {})) {
    if (!Array.isArray(entries)) {
      continue;
    }
    for (const entry of entries) {
      const at = Array.isArray(entry) ? utcInstant(day, entry[0]) : null;
      const height = Array.isArray(entry) ? readNumber(entry[1]) : null;
      if (at !== null && height !== null) {
        levels.push({ at, height });
      }
    }
  }
  levels.sort((a, b) => a.at - b.at);
  return levels.filter((level, i) => i === 0 || level.at !== levels[i - 1].at);
}

/**
 * @description The daily coefficients of a coeff answer: a list of months,
 * each a list of days starting at the asked date, each a list of the
 * coefficients of the day's high tides (strings, sometimes wrapped once
 * more in a list).
 * @param {Array} json - The answer.
 * @param {string} startDay - The asked UTC day, YYYY-MM-DD.
 * @returns {Array<{ day: string, coefficients: Array<number>, max: number }>} The days.
 */
function readCoefficients(json, startDay) {
  const start = utcInstant(startDay, '00:00');
  if (!Array.isArray(json) || start === null) {
    return [];
  }
  const days = [];
  for (const month of json) {
    if (!Array.isArray(month)) {
      continue;
    }
    for (const daily of month) {
      const values = (Array.isArray(daily) ? daily : [])
        .map((item) => readNumber(Array.isArray(item) ? item[0] : item))
        .filter((value) => value !== null)
        .map(Math.round);
      const day = new Date(start + days.length * DAY).toISOString().slice(0, 10);
      days.push({ day, coefficients: values, max: values.length ? Math.max(...values) : null });
    }
  }
  return days.filter((entry) => entry.max !== null);
}

export { readTides, readLevels, readCoefficients };
