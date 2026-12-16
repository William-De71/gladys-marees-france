// -----------------------------------------------------------------------------
// Tide computations, pure functions on the predictions of predictor.js.
//
// Every instant is a UTC timestamp in milliseconds; the local days and times
// are computed with the timezone of Gladys (time.js) only for display and for
// the "today" / "tomorrow" boundaries.
//
// Heights are in metres above the chart datum (zéro hydrographique); a
// coefficient (20 to 120) belongs to a high tide.
// -----------------------------------------------------------------------------

import { localDay, zonedTime } from './time.js';

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const TIDE_TYPES = { HIGH: 'high', LOW: 'low' };
// A water height read between two points 5 minutes apart; a gap larger
// than this means missing data, not something to interpolate across.
const MAX_LEVEL_GAP_MS = 15 * MINUTE;
const MAX_CHART_POINTS = 300;

/**
 * @description The UTC instant of a day key and a "HH:MM" or "HH:MM:SS" time.
 * @param {string} day - YYYY-MM-DD.
 * @param {string} time - The time.
 * @returns {number|null} The instant (ms).
 */
function utcInstant(day, time) {
  const date = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day ?? '');
  const clock = /^(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(time ?? '');
  if (!date || !clock || Number(clock[1]) > 23 || Number(clock[2]) > 59) {
    return null;
  }
  return Date.UTC(
    Number(date[1]),
    Number(date[2]) - 1,
    Number(date[3]),
    Number(clock[1]),
    Number(clock[2]),
    Number(clock[3] ?? 0),
  );
}

/**
 * @description Give each low tide the coefficient of the nearest high tide
 * (the tidal range it belongs to): that is what a "low tide with a coefficient
 * of 95" means to someone fishing on foot.
 * @param {Array<object>} tides - The tides, sorted; changed in place.
 * @returns {Array<object>} The same tides.
 */
function pairLowTides(tides) {
  const highs = tides.filter((tide) => tide.type === TIDE_TYPES.HIGH && tide.coefficient);
  for (const tide of tides) {
    if (tide.type === TIDE_TYPES.LOW && highs.length > 0) {
      const nearest = highs.reduce((best, high) =>
        Math.abs(high.at - tide.at) < Math.abs(best.at - tide.at) ? high : best,
      );
      tide.coefficient = Math.abs(nearest.at - tide.at) < 9 * HOUR ? nearest.coefficient : null;
    }
  }
  return tides;
}

/**
 * @description The water height at an instant, linearly interpolated.
 * @param {Array<{ at: number, height: number }>} levels - The heights.
 * @param {number} at - The instant.
 * @returns {number|null} The height (2 decimals), null outside the data.
 */
function heightAt(levels, at) {
  if (!levels.length || at < levels[0].at || at > levels[levels.length - 1].at) {
    return null;
  }
  let low = 0;
  let high = levels.length - 1;
  while (high - low > 1) {
    const middle = (low + high) >> 1;
    if (levels[middle].at <= at) {
      low = middle;
    } else {
      high = middle;
    }
  }
  const a = levels[low];
  const b = levels[high];
  if (a.at === at || a === b) {
    return a.height;
  }
  if (b.at - a.at > MAX_LEVEL_GAP_MS) {
    return null;
  }
  const value = a.height + ((b.height - a.height) * (at - a.at)) / (b.at - a.at);
  return Math.round(value * 100) / 100;
}

/**
 * @description The next tide after an instant (strictly later), of a type.
 * @param {Array<object>} tides - The tides.
 * @param {number} at - The instant.
 * @param {string} [type] - high, low, or any when absent.
 * @returns {object|null} The tide.
 */
const nextTide = (tides, at, type) =>
  tides.find((tide) => tide.at > at && (!type || tide.type === type)) ?? null;

/**
 * @description The last tide at or before an instant.
 * @param {Array<object>} tides - The tides.
 * @param {number} at - The instant.
 * @returns {object|null} The tide.
 */
function previousTide(tides, at) {
  for (let i = tides.length - 1; i >= 0; i -= 1) {
    if (tides[i].at <= at) {
      return tides[i];
    }
  }
  return null;
}

/**
 * @description Rising or falling: the tide goes towards the next extreme.
 * @param {Array<object>} tides - The tides.
 * @param {number} at - The instant.
 * @returns {'rising'|'falling'|null} The trend, null without a next tide.
 */
function trendAt(tides, at) {
  const next = nextTide(tides, at);
  if (!next) {
    return null;
  }
  return next.type === TIDE_TYPES.HIGH ? 'rising' : 'falling';
}

/**
 * @description The local day after a day.
 * @param {string} day - YYYY-MM-DD.
 * @param {number} [count] - Days to add.
 * @returns {string} YYYY-MM-DD.
 */
function addDays(day, count = 1) {
  const start = utcInstant(day, '00:00');
  return new Date(start + count * DAY).toISOString().slice(0, 10);
}

/**
 * @description The tides of a local day (timezone of Gladys).
 * @param {Array<object>} tides - The tides.
 * @param {string} day - The local day, YYYY-MM-DD.
 * @param {string} timezone - IANA timezone.
 * @returns {Array<object>} The tides of that day.
 */
const tidesOfDay = (tides, day, timezone) =>
  tides.filter((tide) => localDay(new Date(tide.at), timezone) === day);

/**
 * @description The highest coefficient of a local day.
 * @param {Array<object>} tides - The tides.
 * @param {string} day - The local day.
 * @param {string} timezone - IANA timezone.
 * @returns {number|null} The coefficient.
 */
function maxCoefficient(tides, day, timezone) {
  const values = tidesOfDay(tides, day, timezone)
    .filter((tide) => tide.type === TIDE_TYPES.HIGH && tide.coefficient !== null)
    .map((tide) => tide.coefficient);
  return values.length ? Math.max(...values) : null;
}

/**
 * @description The water heights of a local day, for a chart (at most 300
 * points: 288 on a normal day, 300 on the 25-hour day of the autumn change).
 * @param {Array<{ at: number, height: number }>} levels - The heights.
 * @param {string} day - The local day.
 * @param {string} timezone - IANA timezone.
 * @returns {Array<{ at: number, height: number }>} The points.
 */
function levelsOfDay(levels, day, timezone) {
  const start = zonedTime(day, 0, timezone).getTime();
  const end = zonedTime(addDays(day), 0, timezone).getTime();
  const points = levels.filter((level) => level.at >= start && level.at < end);
  if (points.length <= MAX_CHART_POINTS) {
    return points;
  }
  const step = Math.ceil(points.length / MAX_CHART_POINTS);
  return points.filter((_, i) => i % step === 0);
}

/**
 * @description Whole minutes from an instant to a later one (rounded up: a
 * tide 30 s away is "in 1 minute").
 * @param {number} from - The current instant.
 * @param {number} to - The later instant.
 * @returns {number} Minutes, 0 when reached.
 */
const minutesBetween = (from, to) => Math.max(0, Math.ceil((to - from) / MINUTE));

export {
  MINUTE,
  HOUR,
  DAY,
  TIDE_TYPES,
  MAX_CHART_POINTS,
  utcInstant,
  pairLowTides,
  heightAt,
  nextTide,
  previousTide,
  trendAt,
  addDays,
  tidesOfDay,
  maxCoefficient,
  levelsOfDay,
  minutesBetween,
};
