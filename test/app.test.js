// The whole integration against the fake Gladys of the SDK
// (`@gladysassistant/integration-sdk/testing`), which checks the discovered
// devices and the states like the host API does, and a fake predictor.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { validateWidgetContent } from '@gladysassistant/integration-sdk';

import { createApp, SCENE_ACTIONS, ACTIONS } from '../src/app.js';
import { createPredictor } from '../src/predictor.js';
import { WIDGETS } from '../src/widgets.js';
import { TRIGGERS } from '../src/events.js';
import { NOW, MINUTE, TIMEZONE, silent, dataDir, fakePredictor } from './helpers/fixtures.js';

const BREST = 'ext:test-integration:port:BREST';

/**
 * @description The integration, connected to a fake Gladys and a fake predictor.
 * @param {object} [options] - `{ config, predictor, dir, now }`.
 * @returns {Promise<object>} `{ gladys, app, predictor, clock, dir }`.
 */
async function startApp({
  config = { port: 'BREST' },
  predictor = fakePredictor(),
  dir = dataDir(),
  now = NOW,
} = {}) {
  const clock = { now };
  const gladys = createFakeGladys({ config });
  const app = createApp(gladys, {
    predictor,
    dataDir: dir,
    now: () => clock.now,
    timezone: TIMEZONE,
    logger: silent,
  });
  await gladys.connect();
  return { gladys, app, predictor, clock, dir };
}

const created = async (gladys, externalId) => {
  const device = gladys.fake.discoveredDevices.find((d) => d.external_id === externalId);
  assert.ok(device, `${externalId} is offered`);
  await gladys.fake.deviceCreated(device);
  return device;
};
const eventsOf = (gladys, key) => gladys.fake.sceneEvents.filter((event) => event.key === key);

test('connect: one computation, one device offered and accepted, status connected', async (t) => {
  const { gladys, app, predictor } = await startApp();
  t.after(() => app.stop());
  assert.deepEqual(predictor.calls, ['BREST']);
  assert.deepEqual(
    gladys.fake.discoveredDevices.map((d) => d.external_id),
    [BREST],
  );
  assert.equal(gladys.fake.connectionStatus.connected, true);
  assert.equal(gladys.fake.connectionStatus.message.fr, 'Marées de Brest à jour.');
  // Nothing published before the user creates the device.
  assert.equal(gladys.fake.states.length, 0);
  await created(gladys, BREST);
  assert.equal(gladys.fake.lastState(`${BREST}:next_high_in`), 142);
  assert.equal(gladys.fake.lastState(`${BREST}:trend`), 'Montante');
  assert.equal(gladys.fake.lastState(`${BREST}:coefficient`), 62);
});

test('the minute timer: countdowns, height on 5-minute steps', async () => {
  const { gladys, app, clock } = await startApp();
  await created(gladys, BREST);
  const height = gladys.fake.lastState(`${BREST}:height`);
  clock.now += MINUTE;
  await app.tick();
  assert.equal(gladys.fake.lastState(`${BREST}:next_high_in`), 141);
  assert.equal(gladys.fake.lastState(`${BREST}:height`), height, 'same 5-minute step');
  clock.now += 5 * MINUTE;
  await app.tick();
  assert.notEqual(gladys.fake.lastState(`${BREST}:height`), height);
  app.stop();
});

test('scene events: each one once, at its minute, never twice after a restart', async (t) => {
  const { gladys, app, clock, dir } = await startApp();
  const high = Date.parse('2026-10-15T18:22:00Z');
  clock.now = high - 30 * MINUTE + 1000;
  await app.tick();
  const soon = eventsOf(gladys, TRIGGERS.TIDE_UPCOMING).filter(
    (event) => event.data.tide_datetime === '2026-10-15T18:22:00.000Z',
  );
  // Within the 10-minute grace: 30 min before (just now), not 45 min.
  assert.deepEqual(
    soon.map((event) => event.data.minutes_before),
    ['30'],
  );
  await app.tick();
  assert.equal(eventsOf(gladys, TRIGGERS.TIDE_UPCOMING).length, soon.length);
  app.stop();
  const again = await startApp({ dir, now: clock.now + 1000 });
  t.after(() => again.app.stop());
  assert.equal(eventsOf(again.gladys, TRIGGERS.TIDE_UPCOMING).length, 0);
  again.clock.now = high - 15 * MINUTE + 1000;
  await again.app.tick();
  again.clock.now = high + 1000;
  await again.app.tick();
  assert.deepEqual(
    eventsOf(again.gladys, TRIGGERS.TIDE_UPCOMING).map((event) => event.data.minutes_before),
    ['15', '0'],
  );
  // No spring tide: the coefficient of the evening is 62.
  assert.equal(eventsOf(again.gladys, TRIGGERS.SPRING_TIDE).length, 0);
});

test('an event missed by more than 10 minutes is dropped', async (t) => {
  const { gladys, app, clock } = await startApp();
  t.after(() => app.stop());
  clock.now = Date.parse('2026-10-15T18:22:00Z') + 11 * MINUTE;
  await app.tick();
  assert.ok(!eventsOf(gladys, TRIGGERS.TIDE_UPCOMING).some((e) => e.data.minutes_before === '0'));
});

test('computed again when the local day changes, only then', async (t) => {
  const { app, predictor, clock } = await startApp();
  t.after(() => app.stop());
  // 23:59 in Paris, then midnight.
  clock.now = Date.parse('2026-10-15T21:59:00Z');
  await app.tick();
  assert.equal(predictor.calls.length, 1);
  clock.now += MINUTE;
  await app.tick();
  assert.equal(predictor.calls.length, 2);
  await app.tick();
  assert.equal(predictor.calls.length, 2);
});

test('a failed computation is explained, and tried again', async (t) => {
  const predictor = fakePredictor();
  predictor.fail = new Error('broken');
  const { gladys, app, clock } = await startApp({ predictor });
  t.after(() => app.stop());
  assert.equal(gladys.fake.connectionStatus.connected, false);
  assert.match(gladys.fake.connectionStatus.message.fr, /n’ont pas pu être calculées/);
  predictor.fail = null;
  clock.now += MINUTE;
  await app.tick();
  assert.equal(gladys.fake.connectionStatus.connected, true);
});

test('a harbor removed from the list: said in the status and in its widgets', async (t) => {
  const { gladys, app } = await startApp({ config: { port: 'AGADIR' } });
  t.after(() => app.stop());
  assert.equal(gladys.fake.connectionStatus.connected, false);
  assert.match(gladys.fake.connectionStatus.message.fr, /Plus disponible : Agadir \(Maroc\)/);
  await gladys.fake.configUpdated({ port: 'BREST', other_ports: 'Vannes' });
  assert.equal(gladys.fake.connectionStatus.connected, true);
  assert.match(gladys.fake.connectionStatus.message.en, /No longer available: Vannes\./);
  // The widget of the old device never shows the tides of another harbor.
  const ack = await gladys.fake.widgetGet(WIDGETS.TODAY, {
    language: 'fr',
    settings: { port: 'ext:test-integration:port:AGADIR' },
  });
  assert.deepEqual(validateWidgetContent(ack.data.content), []);
  assert.match(ack.data.content.components[0].text, /^Agadir \(Maroc\) n’est plus disponible/);
});

test('the real predictor, end to end', async (t) => {
  const { gladys, app } = await startApp({
    config: { port: 'SAINT-MALO', other_ports: 'Saint-Gilles-Croix-de-Vie' },
    predictor: createPredictor(),
  });
  t.after(() => app.stop());
  assert.equal(gladys.fake.discoveredDevices.length, 2);
  for (const key of Object.values(WIDGETS)) {
    for (const id of ['SAINT-MALO', 'ST-GILLES-CROIX-DE-VIE']) {
      const ack = await gladys.fake.widgetGet(key, {
        language: 'fr',
        settings: { port: `ext:test-integration:port:${id}` },
      });
      assert.deepEqual(validateWidgetContent(ack.data.content), [], key);
      const caption = ack.data.content.components.at(-1).text;
      assert.equal(/^≈ d’après Les Sables/.test(caption), id !== 'SAINT-MALO');
    }
  }
});

test('configuration: names, unknown harbors, the five-harbor limit', async (t) => {
  const { gladys, app } = await startApp({
    config: {
      port: 'BREST',
      other_ports: 'st malo; Atlantis, brest, Le Havre, Roscoff, Concarneau, Dunkerque',
    },
  });
  t.after(() => app.stop());
  assert.deepEqual(
    app.getResolved().map((port) => port.id),
    ['BREST', 'SAINT-MALO', 'LE_HAVRE', 'ROSCOFF'],
  );
  assert.deepEqual(
    app.getUnresolved().map((u) => u.entry),
    ['Atlantis'],
  );
  const message = gladys.fake.connectionStatus.message;
  assert.match(message.en, /Not found: Atlantis\./);
  assert.match(message.en, /Ignored \(5 harbors at most\): Concarneau, Dunkerque\./);
  for (const text of Object.values(message)) {
    assert.ok(text.length <= 200);
  }
  await gladys.fake.configUpdated({ port: '', other_ports: '' });
  assert.equal(gladys.fake.connectionStatus.connected, false);
  assert.match(gladys.fake.connectionStatus.message.fr, /Aucun port configuré/);
});

test('widgets: the first harbor by default, the one of the setting otherwise', async (t) => {
  const { gladys, app } = await startApp({
    config: { port: 'BREST', other_ports: 'Fort-de-France' },
  });
  t.after(() => app.stop());
  for (const key of Object.values(WIDGETS)) {
    for (const settings of [{}, { port: 'ext:test-integration:port:FORT-DE-FRANCE' }]) {
      const ack = await gladys.fake.widgetGet(key, { language: 'fr', settings });
      assert.equal(ack.success, true, `${key}: ${ack.error}`);
      assert.deepEqual(validateWidgetContent(ack.data.content), [], key);
    }
  }
  const ack = await gladys.fake.widgetGet(WIDGETS.TODAY, {
    language: 'en',
    settings: { port: 'ext:test-integration:port:FORT-DE-FRANCE' },
  });
  assert.equal(ack.data.content.components[0].text, 'Fort-de-France (Martinique)');
});

test('scene action: the next tide of a harbor', async (t) => {
  const { gladys, app } = await startApp();
  t.after(() => app.stop());
  const ack = await gladys.fake.sceneAction(SCENE_ACTIONS.GET_NEXT_TIDE, {
    port: BREST,
    tide: 'high',
  });
  assert.equal(ack.success, true, ack.error);
  assert.equal(ack.data.outputs.tide_time, '20:22');
  const any = await gladys.fake.sceneAction(SCENE_ACTIONS.GET_NEXT_TIDE, {});
  assert.equal(any.data.outputs.port_name, 'Marée Brest');
  const bad = await gladys.fake.sceneAction(SCENE_ACTIONS.GET_NEXT_TIDE, {
    port: 'ext:test-integration:port:NOPE',
  });
  assert.equal(bad.success, false);
});

test('configuration actions: find a harbor, compute again, diagnostic', async (t) => {
  const lines = [];
  const predictor = fakePredictor();
  const clock = { now: NOW };
  const gladys = createFakeGladys({ config: { port: 'BREST' } });
  const app = createApp(gladys, {
    predictor,
    dataDir: dataDir(),
    now: () => clock.now,
    timezone: TIMEZONE,
    logger: { ...silent, info: (line) => lines.push(line) },
  });
  await gladys.connect();
  t.after(() => app.stop());
  const find = await gladys.fake.action(ACTIONS.FIND_PORT, { query: 'concarneau' });
  assert.match(find.data.message.fr, /^1 trouvé\(s\) : Concarneau\./);
  const none = await gladys.fake.action(ACTIONS.FIND_PORT, { query: 'atlantis' });
  assert.match(none.data.message.en, /No harbor matches "atlantis"/);
  const many = await gladys.fake.action(ACTIONS.FIND_PORT, { query: 'saint' });
  assert.ok(many.data.message.de.length <= 300);
  const refresh = await gladys.fake.action(ACTIONS.REFRESH);
  assert.equal(refresh.data.message.en, 'Tides computed for 1 harbor(s).');
  assert.equal(predictor.calls.length, 2);
  const diagnostic = await gladys.fake.action(ACTIONS.DIAGNOSTIC);
  assert.match(diagnostic.data.message.fr, /Journaux/);
  assert.ok(lines.some((line) => /Diagnostic: BREST \([\w-]+\): 30 tides, 864 heights/.test(line)));
});
