// -----------------------------------------------------------------------------
// The Marées France integration: every handler, registered on a Gladys client.
//
// Tides of the French harbors (mainland and overseas), computed locally from
// open data (predictor.js):
//   - devices (device.js): one per harbor, water height now, rising or
//     falling, next high and low tides, coefficients;
//   - scene triggers (events.js): a high or low tide in N minutes (or now),
//     a spring tide of a coefficient of at least N;
//   - scene action: the next tide of a harbor, for a notification;
//   - dashboard widgets (widgets.js): the tide of the day with its curve, the
//     next tides, the coefficients of the coming two weeks.
//
// The predictions of each harbor are computed again when the day changes; the
// states, the countdowns and the scene events on a one-minute timer.
// Transport: local, the integration never uses the network.
//
// index.js only creates the SDK client; the tests drive this module with the
// fake Gladys of the SDK (test/app.test.js).
// -----------------------------------------------------------------------------

import { logger as sdkLogger } from '@gladysassistant/integration-sdk';
import {
  normalizeConfig,
  portEntries,
  readLanguage,
  INTERNAL_KEYS,
  AUTO_LANGUAGE,
} from './config.js';
import { createPredictor } from './predictor.js';
import {
  PORTS,
  REMOVED_PORTS,
  resolvePort,
  removedPort,
  searchPorts,
  displayName,
  optionLabel,
} from './ports.js';
import { createStore } from './store.js';
import { resolveTimezone, localDay } from './time.js';
import { MINUTE, DAY } from './tides.js';
import {
  idsOf,
  portIdFromExternalId,
  buildPortDevice,
  buildPortStates,
  snapshotOf,
} from './device.js';
import { eventsBetween, nextTideOutputs } from './events.js';
import {
  WIDGETS,
  messageContent,
  buildTodayWidget,
  buildListWidget,
  buildCoefficientsWidget,
} from './widgets.js';
import { t, all, LANGUAGES } from './i18n.js';

const ACTIONS = { FIND_PORT: 'find_port', REFRESH: 'refresh', DIAGNOSTIC: 'diagnostic' };
const SCENE_ACTIONS = { GET_NEXT_TIDE: 'get_next_tide' };
// Language of the texts before any widget asked for one: the users of a
// French tide service mostly read French.
const DEFAULT_LANGUAGE = 'fr';
// An event missed by more than this (container stopped) is dropped: a
// "high tide in 30 minutes" scene an hour late would surprise more than help.
const GRACE_MS = 10 * MINUTE;
const KEEP_FIRED_MS = 3 * DAY;
// The water height is published on 5-minute steps, as it is computed:
// a state a minute would only grow the history.
const HEIGHT_STEP_MS = 5 * MINUTE;

/**
 * @description Register every handler of the integration on a Gladys client.
 * @param {object} gladys - A GladysIntegration (or the fake Gladys of the SDK).
 * @param {object} [options] - Options.
 * @param {object} [options.predictor] - The predictor (tests).
 * @param {string} [options.dataDir] - Directory of the JSON files.
 * @param {Function} [options.now] - `() => number` in ms (tests).
 * @param {string} [options.timezone] - Timezone of Gladys (tests).
 * @param {object} [options.logger] - Logger.
 * @returns {object} Handles for the tests.
 * @example
 * createApp(new GladysIntegration());
 */
function createApp(
  gladys,
  {
    predictor = createPredictor(),
    dataDir,
    now = () => Date.now(),
    timezone = resolveTimezone(),
    logger = sdkLogger,
  } = {},
) {
  const storeOptions = { logger, ...(dataDir ? { dir: dataDir } : {}) };
  const firedStore = createStore('fired.json', storeOptions);

  let config = normalizeConfig();
  let language = DEFAULT_LANGUAGE;
  let createdDevices = new Set();
  // The harbors of the configuration, resolved, and the entries that were not.
  let resolved = [];
  let unresolved = [];
  let dropped = [];
  // port id -> { tides, levels, coefficients, day }
  const data = new Map();
  // port id -> message
  const errors = new Map();
  let fired = new Map();
  let timer = null;
  let running = false;
  let lastStatus = null;
  let lastDiscovery = null;

  /**
   * @description Remember the language of a request, and store it when it changed.
   * @param {string} next - The language.
   */
  function rememberLanguage(next) {
    if (typeof next !== 'string' || !/^[a-z]{2}$/.test(next) || next === language) {
      return;
    }
    language = next;
    gladys
      .setConfig({ [INTERNAL_KEYS.language]: next })
      .catch((err) => logger.warn(`Unable to store the language: ${err.message}`));
  }

  const textLanguage = () => (config.language === AUTO_LANGUAGE ? language : config.language);
  const today = () => localDay(new Date(now()), timezone);
  const isCreated = (portId) => createdDevices.has(idsOf(gladys, portId).device);
  const portById = (portId) => resolved.find((port) => port.id === portId) ?? null;

  /**
   * @description Report the connection status, only when it changed.
   * @param {boolean} connected - Connected or not.
   * @param {object} message - The multi-language message.
   * @returns {Promise<void>}
   */
  async function reportStatus(connected, message) {
    const signature = JSON.stringify([connected, message]);
    if (signature === lastStatus) {
      return;
    }
    lastStatus = signature;
    try {
      await gladys.setConnectionStatus(connected, message);
    } catch (err) {
      lastStatus = null;
      logger.error('Unable to report the connection status', err);
    }
  }

  /**
   * @description The connection status of the current state.
   * @returns {Promise<void>}
   */
  async function updateStatus() {
    const removed = unresolved.filter((u) => u.removed).map((u) => displayName(u.removed));
    const unknown = unresolved.filter((u) => !u.removed).map((u) => u.entry);
    if (resolved.length === 0) {
      let message = all('statusNoPort');
      if (removed.length > 0) {
        message = all('statusRemoved', { entries: removed.join(', ') });
      } else if (unknown.length > 0) {
        message = all('statusUnresolved', { entries: unknown.join(', ') });
      }
      await reportStatus(false, message);
      return;
    }
    const ready = resolved.filter((port) => data.has(port.id));
    if (ready.length === 0) {
      await reportStatus(false, all(errors.size > 0 ? 'statusError' : 'statusPending'));
      return;
    }
    const names = ready.map((port) => port.name).join(', ');
    const notes = [
      ...(removed.length ? ['noteRemoved'] : []),
      ...(unknown.length ? ['noteUnresolved'] : []),
      ...(dropped.length ? ['noteDropped'] : []),
    ];
    const message = Object.fromEntries(
      LANGUAGES.map((l) => [
        l,
        [
          t('statusOk', l, { ports: names }),
          ...notes.map((note) =>
            t(note, l, {
              removed: removed.join(', '),
              entries: unknown.join(', '),
              dropped: dropped.join(', '),
            }),
          ),
        ]
          .join(' ')
          .slice(0, 200),
      ]),
    );
    await reportStatus(true, message);
  }

  /**
   * @description Resolve the harbors of the configuration against the list.
   */
  function resolveConfig() {
    const { entries, dropped: beyond } = portEntries(config);
    resolved = [];
    unresolved = [];
    dropped = beyond;
    for (const entry of entries) {
      const removed = removedPort(entry);
      if (removed) {
        unresolved.push({ entry, removed, candidates: [] });
        logger.warn(`Harbor "${entry}" is not available any more: no open data to predict it`);
        continue;
      }
      const { port, candidates } = resolvePort(PORTS, entry);
      if (port && !resolved.some((known) => known.id === port.id)) {
        resolved.push(port);
      } else if (!port) {
        unresolved.push({ entry, candidates });
        logger.warn(
          `Harbor "${entry}" not found${candidates.length ? `, did you mean: ${candidates.map(displayName).join(', ')}` : ''}`,
        );
      }
    }
  }

  /**
   * @description Refresh the list of the devices the user created.
   * @returns {Promise<void>}
   */
  async function refreshCreatedDevices() {
    try {
      const devices = await gladys.getDevices();
      createdDevices = new Set(devices.map((device) => device.external_id));
    } catch (err) {
      logger.warn(`Unable to read the devices: ${err.message}`);
    }
  }

  /**
   * @description Publish the states of the created harbor devices.
   * @returns {Promise<void>}
   */
  async function publishStates() {
    const at = now();
    const lang = textLanguage();
    const states = resolved
      .filter((port) => data.has(port.id) && isCreated(port.id))
      .flatMap((port) => {
        const snapshot = snapshotOf(data.get(port.id), at, timezone);
        snapshot.height = snapshotOf(
          data.get(port.id),
          Math.floor(at / HEIGHT_STEP_MS) * HEIGHT_STEP_MS,
          timezone,
        ).height;
        return buildPortStates(gladys, port, snapshot, lang, timezone);
      });
    if (states.length > 0) {
      await gladys.publishChangedStates(states);
    }
  }

  const publishQuietly = () =>
    publishStates().catch((err) => logger.warn(`Unable to publish the states: ${err.message}`));

  const refreshWidgets = () =>
    Object.values(WIDGETS).forEach((key) => gladys.requestWidgetRefresh(key));

  /**
   * @description Offer the harbor devices, only when the list changed.
   * @param {boolean} [force] - Send it even when unchanged.
   * @returns {Promise<number>} How many devices are offered.
   */
  async function publishDiscoveredDevices(force = false) {
    const lang = textLanguage();
    const devices = resolved
      .filter((port) => data.has(port.id))
      .map((port) => buildPortDevice(gladys, port, lang));
    const signature = JSON.stringify(
      devices.map((d) => [d.external_id, d.name, d.features.length]),
    );
    if (force || signature !== lastDiscovery) {
      await gladys.publishDiscoveredDevices(devices);
      lastDiscovery = signature;
    }
    return devices.length;
  }

  /**
   * @description Compute the predictions of the harbors that miss the ones of
   * today (or of every harbor), then publish what changed.
   * @param {object} [options] - Options.
   * @param {boolean} [options.force] - Compute every harbor again.
   * @returns {Promise<{ ok: Array<string>, failed: Array<string> }>} The result.
   */
  async function refresh({ force = false } = {}) {
    const ok = [];
    const failed = [];
    const day = today();
    for (const port of resolved.filter((p) => force || data.get(p.id)?.day !== day)) {
      try {
        data.set(port.id, { ...predictor.predict(port, { now: now(), timezone }), day });
        errors.delete(port.id);
        ok.push(port.id);
      } catch (err) {
        errors.set(port.id, err.message);
        failed.push(port.id);
        logger.warn(`Tides of ${port.id} not computed: ${err.message}`);
      }
    }
    if (ok.length > 0) {
      logger.info(`Tides computed: ${ok.join(', ')}`);
      await publishDiscoveredDevices().catch((err) =>
        logger.warn(`Unable to offer the devices: ${err.message}`),
      );
      await publishQuietly();
      refreshWidgets();
    }
    await updateStatus();
    return { ok, failed };
  }

  /**
   * @description Whether a harbor misses the predictions of today.
   * @returns {boolean} True when due.
   */
  const refreshDue = () => resolved.some((port) => data.get(port.id)?.day !== today());

  /**
   * @description Publish the scene events reached and not fired yet.
   * @returns {Promise<number>} How many were published.
   */
  async function fireEvents() {
    const at = now();
    const lang = textLanguage();
    const events = resolved
      .filter((port) => data.has(port.id))
      .flatMap((port) =>
        eventsBetween(
          gladys,
          port,
          data.get(port.id).tides,
          { from: at - GRACE_MS, to: at },
          timezone,
          lang,
        ),
      )
      .filter((event) => !fired.has(event.id));
    let count = 0;
    for (const event of events) {
      try {
        await gladys.publishSceneEvent(event.key, event.data);
        fired.set(event.id, event.at);
        count += 1;
      } catch (err) {
        // Kept for the next minute, within the grace delay.
        logger.warn(`Unable to publish the scene event ${event.key}: ${err.message}`);
        break;
      }
    }
    if (count > 0) {
      for (const [id, time] of fired) {
        if (time < at - KEEP_FIRED_MS) {
          fired.delete(id);
        }
      }
      await firedStore.save(Object.fromEntries(fired));
      logger.debug?.(`${count} scene event(s) published`);
    }
    return count;
  }

  /**
   * @description One minute of the integration: predictions, events, states.
   * @returns {Promise<void>}
   */
  async function tick() {
    if (refreshDue()) {
      await refresh();
    }
    await fireEvents().catch((err) => logger.warn(`Scene events: ${err.message}`));
    await publishQuietly();
  }

  /**
   * @description Wait for the next minute (plus one second), then tick.
   */
  function schedule() {
    clearTimeout(timer);
    if (!running) {
      return;
    }
    const delay = MINUTE - (now() % MINUTE) + 1000;
    timer = setTimeout(() => {
      tick()
        .catch((err) => logger.warn(`Tick: ${err.message}`))
        .finally(schedule);
    }, delay);
    timer.unref?.();
  }

  // --- Dashboard widgets -------------------------------------------------------------

  /**
   * @description The harbor of a widget: its `port` setting (a harbor device
   * external id), else the first harbor of the configuration.
   * @param {object} settings - The widget settings.
   * @param {string} lang - The user language.
   * @returns {{ port: object, data: object }|{ content: object }} The harbor, or a message.
   */
  function widgetPort(settings, lang) {
    const wanted = portIdFromExternalId(settings?.port);
    const removed = REMOVED_PORTS.find((port) => port.id === wanted);
    if (removed) {
      return { content: messageContent(t('portRemoved', lang, { port: displayName(removed) })) };
    }
    if (resolved.length === 0) {
      return { content: messageContent(t('noPort', lang)) };
    }
    const port = (wanted && portById(wanted)) || resolved[0];
    const portData = data.get(port.id);
    if (!portData) {
      return { content: messageContent(t('statusError', lang)) };
    }
    return { port, data: portData };
  }

  const widget =
    (build) =>
    async ({ settings = {}, language: lang }) => {
      rememberLanguage(lang);
      const found = widgetPort(settings, lang);
      return found.content ?? build({ ...found, now: now(), timezone, language: lang });
    };

  gladys.onWidgetGet(WIDGETS.TODAY, widget(buildTodayWidget));
  gladys.onWidgetGet(WIDGETS.LIST, widget(buildListWidget));
  gladys.onWidgetGet(WIDGETS.COEFFICIENTS, widget(buildCoefficientsWidget));

  // --- Scene action ------------------------------------------------------------------
  gladys.onSceneAction(SCENE_ACTIONS.GET_NEXT_TIDE, async (fields = {}) => {
    const wanted = portIdFromExternalId(fields.port);
    const port = (wanted && portById(wanted)) || (!fields.port ? resolved[0] : null);
    if (!port) {
      throw new Error(`Unknown harbor: ${fields.port ?? '(none configured)'}`);
    }
    if (!data.has(port.id)) {
      await refresh();
    }
    if (!data.has(port.id)) {
      throw new Error(`No tide data for ${port.id}: see the connection status`);
    }
    return nextTideOutputs(
      gladys,
      port,
      data.get(port.id),
      fields.tide,
      now(),
      timezone,
      textLanguage(),
    );
  });

  // --- Configuration screen actions --------------------------------------------------
  gladys.onAction(ACTIONS.FIND_PORT, async (fields = {}) => {
    const query = String(fields.query ?? '').trim();
    if (!query) {
      return all('findEmpty');
    }
    const found = searchPorts(PORTS, query);
    if (found.length === 0) {
      return all('findNone', { query });
    }
    // The message stays short: as many names as fit.
    const names = [];
    for (const port of found) {
      const next = [...names, optionLabel(port)].join(', ');
      if (next.length > 160) {
        break;
      }
      names.push(optionLabel(port));
    }
    return all('findResults', { n: found.length, ports: names.join(', ') });
  });

  gladys.onAction(ACTIONS.REFRESH, async () => {
    if (resolved.length === 0) {
      return all('statusNoPort');
    }
    const { ok, failed } = await refresh({ force: true });
    return failed.length === 0
      ? all('refreshOk', { n: ok.length })
      : all('refreshFailed', { ports: failed.join(', ') });
  });

  gladys.onAction(ACTIONS.DIAGNOSTIC, async () => {
    // Gladys does not pass DEBUG to the container: the details go to the
    // Logs tab, at the info level, on demand.
    const lines = [
      `timezone=${timezone} today=${today()} language=${textLanguage()}`,
      `harbor list: ${PORTS.length}, removed: ${REMOVED_PORTS.length}`,
      `configured: ${[config.port, ...config.otherPorts].join(' | ') || '(none)'}`,
      ...resolved.map((port) => {
        const portData = data.get(port.id);
        const error = errors.get(port.id);
        return `${port.id} (${port.station}${port.approximate ? `, approximate, ${port.shift} min` : ''}): ${portData ? `${portData.tides.length} tides, ${portData.levels.length} heights, ${portData.coefficients.length} coefficient days, day ${portData.day}` : 'no data'}${error ? `, last error: ${error}` : ''}${isCreated(port.id) ? ', device created' : ''}`;
      }),
      ...unresolved.map(
        (u) =>
          `${u.removed ? 'removed' : 'not found'}: "${u.entry}" (${u.candidates.map((p) => p.id).join(', ') || 'no candidate'})`,
      ),
      `scene events fired (3 days): ${fired.size}`,
    ];
    lines.forEach((line) => logger.info(`Diagnostic: ${line}`));
    return all('diagnosticDone', { ports: resolved.length, fired: fired.size });
  });

  // --- Devices -----------------------------------------------------------------------
  gladys.onScanRequest(async () => {
    await refresh();
    const count = await publishDiscoveredDevices(true);
    logger.info(`Scan: ${count} harbor device(s) offered`);
  });

  gladys.onDeviceCreated(async () => {
    await refreshCreatedDevices();
    // States sent before the device existed were dropped by Gladys, and the SDK
    // forgot what it sent for this device: send everything known again.
    await publishQuietly();
    refreshWidgets();
  });

  gladys.onDeviceDeleted(refreshCreatedDevices);

  // --- Configuration -----------------------------------------------------------------

  /**
   * @description Reload the whole config (internal keys included).
   * @param {object} [fallback] - Raw values to use when the read fails.
   * @returns {Promise<void>}
   */
  async function loadConfig(fallback) {
    try {
      const raw = await gladys.getConfig();
      config = normalizeConfig(raw);
      language = readLanguage(raw, language);
    } catch (err) {
      if (fallback) {
        config = normalizeConfig(fallback);
      }
      logger.error('Unable to read the configuration', err);
    }
    resolveConfig();
  }

  /**
   * @description Read what /data kept: the scene events already fired.
   * @returns {Promise<void>}
   */
  async function loadStores() {
    const storedFired = await firedStore.load({});
    fired = new Map(
      Object.entries(storedFired && typeof storedFired === 'object' ? storedFired : {}).filter(
        ([, time]) => Number.isFinite(time),
      ),
    );
  }

  gladys.onConfigUpdated(async (rawConfig) => {
    await loadConfig(rawConfig);
    logger.info(
      `Configuration updated: ${resolved.map((port) => port.id).join(', ') || 'no harbor'}`,
    );
    lastDiscovery = null;
    await refresh();
    await publishDiscoveredDevices().catch(() => {});
    refreshWidgets();
  });

  // --- Connection lifecycle ----------------------------------------------------------
  gladys.on('connected', async () => {
    await loadStores();
    await loadConfig();
    await refreshCreatedDevices();
    lastStatus = null;
    lastDiscovery = null;
    await updateStatus();
    await publishDiscoveredDevices().catch((err) =>
      logger.warn(`Unable to offer the devices: ${err.message}`),
    );
    await tick();
    if (!running) {
      running = true;
      schedule();
    }
  });

  // --- Graceful shutdown -------------------------------------------------------------
  gladys.handleShutdown(async (signal) => {
    logger.info(`Received ${signal} -> graceful shutdown`);
    running = false;
    clearTimeout(timer);
  });

  return {
    tick,
    refresh,
    fireEvents,
    refreshDue,
    getConfig: () => config,
    getResolved: () => resolved,
    getUnresolved: () => unresolved,
    getData: () => data,
    getFired: () => fired,
    stop: () => {
      running = false;
      clearTimeout(timer);
    },
  };
}

export { createApp, ACTIONS, SCENE_ACTIONS, DEFAULT_LANGUAGE, GRACE_MS, HEIGHT_STEP_MS };
