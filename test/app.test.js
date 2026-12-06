// The whole integration against the fake Gladys of the SDK
// (`@gladysassistant/integration-sdk/testing`), which checks the discovered
// devices, the states and the scene events like the host API does, and a
// fake Trafikverket API serving made-up answers (the documented shapes).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { validateWidgetContent } from '@gladysassistant/integration-sdk';

import { createApp, SCENE_ACTIONS, ACTIONS, IDLE_INTERVAL_MS } from '../src/app.js';
import { WIDGETS } from '../src/widgets.js';
import { TRIGGERS } from '../src/events.js';
import {
  fakeTrafikverket,
  storePath,
  silent,
  departure,
  disruption,
  NOW,
  TZ,
  KEY,
} from './helpers/fixtures.js';

const CONFIG = {
  api_key: KEY,
  station_1: 'stockholms central',
  station_1_type: 'SJ Regional',
  station_1_direction: 'Hallsberg',
  station_2: 'm',
  station_3: 'Nowhere',
  interval: '60',
  language: 'fr',
};
const PREFIX = 'ext:test-integration';
const UT_IC = `${PREFIX}:station:c-cst_t-sj-regional_to-hallsberg`;
const RTD = `${PREFIX}:station:c-m`;
const MINUTE = 60 * 1000;

/**
 * @description The integration, connected to a fake Gladys and a fake gateway.
 * @param {object} [options] - `{ config, path, api, logger }`.
 * @returns {Promise<object>} `{ gladys, app, api, clock, path }`.
 */
async function startApp({
  config = CONFIG,
  path = storePath(),
  api = fakeTrafikverket(),
  logger = silent,
} = {}) {
  const clock = { now: NOW };
  const gladys = createFakeGladys({ config });
  const app = createApp(gladys, {
    fetch: api,
    storePath: path,
    now: () => clock.now,
    timeZone: TZ,
    timers: false,
    logger,
  });
  await gladys.connect();
  await app.whenReady();
  return { gladys, app, api, clock, path };
}

const created = async (gladys, externalId) => {
  const device = gladys.fake.discoveredDevices.find((d) => d.external_id === externalId);
  assert.ok(device, `${externalId} is offered`);
  await gladys.fake.deviceCreated(device);
  return device;
};
const eventsOf = (gladys, key) => gladys.fake.sceneEvents.filter((event) => event.key === key);
const widget = async (gladys, key, args) => {
  const answer = await gladys.fake.widgetGet(key, args);
  assert.equal(answer.success, true, JSON.stringify(answer));
  return answer.data.content;
};
const sceneAction = async (gladys, key, fields) => {
  const answer = await gladys.fake.sceneAction(key, fields);
  assert.equal(answer.success, true, JSON.stringify(answer));
  return answer.data.outputs;
};
const paths = (api) => api.calls.map((call) => `${call.objecttype} ${call.station ?? ''}`.trim());

test('two stations become two devices; the unknown name is reported', async (t) => {
  const { gladys, api } = await startApp();
  t.after(() => gladys.fake.shutdown());
  assert.deepEqual(
    gladys.fake.discoveredDevices.map((device) => [device.external_id, device.name]),
    [
      [UT_IC, 'Trafikverket Stockholm C (SJ Regional → Hallsberg)'],
      [RTD, 'Trafikverket Malmö C'],
    ],
  );
  const status = gladys.fake.connectionStatus;
  assert.equal(status.connected, true);
  assert.equal(
    status.message.fr,
    'Connecté à Trafikverket : 2 gare(s), lues toutes les 60 s. Inconnu ou ambigu : Nowhere.',
  );
  // The stations once, one request per station, then their messages.
  assert.deepEqual(paths(api), [
    'TrainStation',
    'TrainAnnouncement Cst',
    'TrainAnnouncement M',
    'TrainStationMessage Cst',
    'TrainStationMessage M',
  ]);
  // The first readings are a baseline: nothing fires.
  assert.deepEqual(gladys.fake.sceneEvents, []);
});

test('the states of a created device: next train, waits, delay, traffic', async (t) => {
  const { gladys } = await startApp();
  t.after(() => gladys.fake.shutdown());
  await created(gladys, UT_IC);
  await created(gladys, RTD);
  assert.equal(
    gladys.fake.lastState(`${UT_IC}:next`),
    'SJ Regional 3529 → Karlstad C · 11 min (+8 min de retard) · voie 15 (changée)',
  );
  assert.equal(gladys.fake.lastState(`${UT_IC}:wait`), 11);
  assert.equal(gladys.fake.lastState(`${UT_IC}:delay`), 8);
  assert.equal(gladys.fake.lastState(`${UT_IC}:traffic`), 'Trafic normal');
  assert.equal(gladys.fake.lastState(`${UT_IC}:disruptions`), 0);
  assert.equal(gladys.fake.lastState(`${RTD}:next`), 'Aucun train annoncé');
  // One text on the screens and in the announcements: one message.
  assert.equal(gladys.fake.lastState(`${RTD}:disruptions`), 1);
  assert.equal(
    gladys.fake.lastState(`${RTD}:traffic`),
    'Information : Ändrade tider mellan Malmö C och København H',
  );
});

test('no key: nothing is read, the status says what to do', async (t) => {
  const { gladys, api } = await startApp({ config: { station_1: 'Cst' } });
  t.after(() => gladys.fake.shutdown());
  assert.equal(api.calls.length, 0);
  assert.deepEqual(gladys.fake.discoveredDevices, []);
  assert.equal(gladys.fake.connectionStatus.connected, false);
  assert.match(gladys.fake.connectionStatus.message.en, /^Enter your Trafikverket API key/);
  assert.match(await textOf(gladys, ACTIONS.TEST_CONNECTION), /^No Trafikverket API key/);
});

test('a refused key: disconnected, told, and not retried in a loop', async (t) => {
  const api = fakeTrafikverket();
  api.state.key = 'another';
  const { gladys } = await startApp({ api });
  t.after(() => gladys.fake.shutdown());
  assert.equal(api.calls.length, 1);
  const status = gladys.fake.connectionStatus;
  assert.equal(status.connected, false);
  assert.match(status.message.de, /^Trafikverket lehnt den API-Schlüssel ab \(HTTP 401/);
  const board = await widget(gladys, WIDGETS.DEPARTURES, { settings: {}, language: 'en' });
  assert.match(board.components[0].text, /^Trafikverket refuses the API key/);
});

test('a train cancelled, delayed, moved; a message begins then ends', async (t) => {
  const { gladys, app, api, clock } = await startApp();
  t.after(() => gladys.fake.shutdown());
  api.state.departures.Cst = [
    ...api.state.departures.Cst,
    departure({ at: '09:50', direction: 'Kil', via: ['Hpbg'], number: '3550' }),
    departure({ at: '10:20', direction: 'Khn', via: ['Hpbg'], number: '3560' }),
  ];
  clock.now += MINUTE;
  await app.readDepartures({ force: true });
  // New trains are not changes (only the 30 min reminder of the 09:50).
  assert.deepEqual(
    gladys.fake.sceneEvents.map((event) => event.key),
    [TRIGGERS.DEPARTURE_SOON],
  );
  api.state.departures.Cst = [
    ...api.state.departures.Cst.slice(0, 8),
    departure({
      at: '09:50',
      actual: '10:02',
      track: '20',
      direction: 'Kil',
      via: ['Hpbg'],
      number: '3550',
    }),
    departure({
      at: '10:20',
      cancelled: true,
      direction: 'Khn',
      via: ['Hpbg'],
      number: '3560',
      deviations: ['Inställt'],
    }),
  ];
  clock.now += MINUTE;
  await app.readDepartures({ force: true });
  const cancelled = eventsOf(gladys, TRIGGERS.DEPARTURE_CANCELLED);
  assert.equal(cancelled.length, 1);
  assert.equal(cancelled[0].data.station, UT_IC);
  assert.equal(
    cancelled[0].data.summary,
    'Le SJ Regional 3560 de 10:20 au départ de Stockholm C pour Kristinehamn est supprimé.',
  );
  assert.deepEqual(
    eventsOf(gladys, TRIGGERS.DEPARTURE_DELAYED).map((event) => [
      event.data.train,
      event.data.minutes,
      event.data.delay_minutes,
    ]),
    [['SJ Regional 3550', '10', 12]],
  );
  assert.deepEqual(
    eventsOf(gladys, TRIGGERS.PLATFORM_CHANGED).map((event) => [
      event.data.platform,
      event.data.previous_platform,
    ]),
    [['20', '18']],
  );
  // The same reading again: nothing new.
  const count = gladys.fake.sceneEvents.length;
  clock.now += MINUTE;
  await app.readDepartures({ force: true });
  assert.equal(gladys.fake.sceneEvents.length, count);
  // A message at Stockholm C, then its end.
  api.state.disruptions.push(disruption());
  await app.disruptionsTick();
  const started = eventsOf(gladys, TRIGGERS.DISRUPTION_STARTED);
  assert.deepEqual(
    started.map((event) => [event.data.station, event.data.kind, event.data.title]),
    [[UT_IC, 'monitor', 'Signalfel mellan Stockholm C och Uppsala C']],
  );
  api.state.disruptions.pop();
  await app.disruptionsTick();
  assert.equal(eventsOf(gladys, TRIGGERS.DISRUPTION_ENDED).length, 1);
});

test('reminders between readings, and a restart never fires twice', async (t) => {
  const path = storePath();
  const first = await startApp({ path });
  // 09:28:40: the Karlstad train (09:32:25) leaves in less than 5 minutes.
  first.clock.now = NOW + 8 * MINUTE + 10000;
  await first.app.checkReminders();
  const soon = eventsOf(first.gladys, TRIGGERS.DEPARTURE_SOON);
  assert.deepEqual(
    soon.map((event) => [event.data.train, event.data.minutes, event.data.platform]),
    [['SJ Regional 3529', '5', '15']],
  );
  await first.gladys.fake.shutdown();
  const second = await startApp({ path });
  t.after(() => second.gladys.fake.shutdown());
  second.clock.now = NOW + 8 * MINUTE + 20000;
  await second.app.checkReminders();
  assert.deepEqual(eventsOf(second.gladys, TRIGGERS.DEPARTURE_SOON), []);
  // The stations are kept in /data: no new reading of the list.
  assert.ok(!second.api.calls.some((call) => call.objecttype === 'TrainStation'));
});

test('at night the stations are read every 10 minutes', async (t) => {
  const { gladys, app, api, clock } = await startApp();
  t.after(() => gladys.fake.shutdown());
  api.state.departures.Cst = [];
  api.state.departures.M = [];
  clock.now += MINUTE;
  await app.readDepartures({ force: true });
  const reads = () => api.calls.filter((call) => call.objecttype === 'TrainAnnouncement').length;
  const before = reads();
  clock.now += 2 * MINUTE;
  await app.readDepartures();
  assert.equal(reads(), before);
  clock.now += IDLE_INTERVAL_MS;
  await app.readDepartures();
  assert.equal(reads(), before + 2);
});

test('widgets: a followed station, several, a typed one, the messages', async (t) => {
  const { gladys, api } = await startApp();
  t.after(() => gladys.fake.shutdown());
  for (const language of ['en', 'fr', 'de', 'es']) {
    for (const content of [
      await widget(gladys, WIDGETS.DEPARTURES, { settings: {}, language }),
      await widget(gladys, WIDGETS.DEPARTURES, {
        settings: { stations: [UT_IC, RTD] },
        language,
      }),
      await widget(gladys, WIDGETS.DISRUPTIONS, { settings: {}, language }),
      await widget(gladys, WIDGETS.DISRUPTIONS, { settings: { network: true }, language }),
    ]) {
      assert.deepEqual(validateWidgetContent(content), [], language);
    }
  }
  const first = await widget(gladys, WIDGETS.DEPARTURES, { settings: {}, language: 'en' });
  assert.equal(first.components[0].text, 'Stockholm C (SJ Regional → Hallsberg)');
  assert.equal(first.components[2].items.length, 1);
  const typed = await widget(gladys, WIDGETS.DEPARTURES, {
    settings: { station_name: 'Stockholm C', type: 'Pendeltåg', count: 2 },
    language: 'en',
  });
  assert.equal(typed.components[0].text, 'Stockholm C (Pendeltåg)');
  assert.deepEqual(
    typed.components[2].items.map((item) => item.label),
    ['09:25 Pendeltåg → Märsta', '09:27 Pendeltåg → Södertälje C'],
  );
  const unknown = await widget(gladys, WIDGETS.DEPARTURES, {
    settings: { station_name: 'Nowhere' },
    language: 'fr',
  });
  assert.equal(unknown.components[0].text, 'Inconnu ou ambigu : Nowhere.');
  const network = await widget(gladys, WIDGETS.DISRUPTIONS, {
    settings: { network: true },
    language: 'en',
  });
  assert.equal(network.components[0].text, 'Station screens of Sweden');
  // The screens only: three messages, each with the name of its station.
  assert.deepEqual(
    network.components[1].items.map((item) => item.badge.text),
    ['Hallsberg', 'Malmö C', 'Linköping C'],
  );
  assert.ok(api.calls.some((call) => /name="MediaType" value="Monitor"/.test(call.body)));
  const mine = await widget(gladys, WIDGETS.DISRUPTIONS, {
    settings: {},
    language: 'en',
  });
  assert.deepEqual(
    mine.components[1].items.map((item) => [item.label, item.value]),
    [
      ['Stockholm C', 'Normal service'],
      ['Malmö C', 'Information'],
    ],
  );
});

test('scene actions: the next trains and the messages of a station', async (t) => {
  const { gladys } = await startApp();
  t.after(() => gladys.fake.shutdown());
  const next = await sceneAction(gladys, SCENE_ACTIONS.GET_NEXT_DEPARTURES, {
    station: UT_IC,
  });
  assert.equal(next.train, 'SJ Regional 3529');
  assert.equal(next.platform, '15');
  assert.equal(next.minutes, 11);
  const traffic = await sceneAction(gladys, SCENE_ACTIONS.GET_STATION_DISRUPTIONS, {
    station: RTD,
  });
  assert.equal(traffic.state, 'info');
  assert.equal(traffic.count, 1);
  // Empty: the first station.
  const first = await sceneAction(gladys, SCENE_ACTIONS.GET_NEXT_DEPARTURES, {});
  assert.equal(first.station_name, 'Stockholm C (SJ Regional → Hallsberg)');
});

/**
 * @description The English answer of a configuration action.
 * @param {object} gladys - The fake Gladys.
 * @param {string} key - The action.
 * @param {object} [fields] - Its fields.
 * @returns {Promise<string>} The text.
 */
async function textOf(gladys, key, fields) {
  const answer = await gladys.fake.action(key, fields);
  assert.equal(answer.success, true, JSON.stringify(answer));
  return answer.data.message.en;
}

test('configuration actions: test, search, diagnostic without the key', async (t) => {
  const logs = [];
  const logger = { ...silent, info: (line) => logs.push(line) };
  const { gladys } = await startApp({ logger });
  t.after(() => gladys.fake.shutdown());
  const tested = await textOf(gladys, ACTIONS.TEST_CONNECTION);
  assert.match(
    tested,
    /^API key accepted: 34 stations known\. · Stockholm C \(SJ Regional → Hallsberg\): 1 train\(s\), next SJ Regional 3529 in 11 min/,
  );
  assert.match(tested, /unknown or ambiguous: Nowhere$/);
  assert.equal(
    await textOf(gladys, ACTIONS.SEARCH_STATION, { query: 'göteborg' }),
    'Stations found (name [signature]):\n• Göteborg C [G]\n• Göteborg Gamlestaden [Gas]',
  );
  assert.match(await textOf(gladys, ACTIONS.SEARCH_STATION, { query: 'r' }), /two letters/);
  assert.match(await textOf(gladys, ACTIONS.SEARCH_STATION, { query: 'zzz' }), /^No station/);
  assert.match(await textOf(gladys, ACTIONS.DIAGNOSTIC), /^Diagnostic written/);
  const report = logs.filter((line) => String(line).startsWith('Trafikverket diagnostic')).join('');
  assert.match(report, /"apiKey":"set \(32 characters\)"/);
  assert.ok(!report.includes(KEY), 'the key never reaches the logs');
});

test('stations added with the buttons, listed and removed', async (t) => {
  const { gladys } = await startApp();
  t.after(() => gladys.fake.shutdown());
  const added = await textOf(gladys, ACTIONS.ADD_STATION, { station: 'g', direction: 'Alingsås' });
  assert.match(added, /^Göteborg C \(→ Alingsås\) is followed \(3 station\(s\) in all\)/);
  assert.deepEqual(gladys.fake.config.added_stations, [
    { station: 'G', type: '', direction: 'Alingsås' },
  ]);
  assert.ok(
    gladys.fake.discoveredDevices.some(
      (device) => device.external_id === `${PREFIX}:station:c-g_to-alingsas`,
    ),
  );
  assert.match(
    await textOf(gladys, ACTIONS.ADD_STATION, {
      station: 'Göteborg C',
      direction: 'alingsås',
    }),
    /already followed/,
  );
  assert.match(await textOf(gladys, ACTIONS.ADD_STATION, { station: 'Nowhere' }), /^Unknown/);
  assert.equal(
    await textOf(gladys, ACTIONS.LIST_STATIONS),
    '4 followed station(s):\n' +
      '1. Stockholm C (SJ Regional → Hallsberg) (form, station 1)\n' +
      '2. Malmö C (form, station 2)\n' +
      '3. Nowhere (form, station 3, unknown to Trafikverket)\n' +
      '4. Göteborg C (→ Alingsås)',
  );
  assert.match(
    await textOf(gladys, ACTIONS.REMOVE_STATION, { station: '2' }),
    /station 2 of the form/,
  );
  assert.match(
    await textOf(gladys, ACTIONS.REMOVE_STATION, { station: '4' }),
    /no longer followed/,
  );
  assert.deepEqual(gladys.fake.config.added_stations, []);
  assert.match(await textOf(gladys, ACTIONS.REMOVE_STATION, { station: 'xyz' }), /^No followed/);
});

test('a new configuration is applied: devices and readings again', async (t) => {
  const { gladys, api } = await startApp();
  t.after(() => gladys.fake.shutdown());
  await gladys.fake.configUpdated({ ...CONFIG, station_2: '', station_3: '', interval: '30' });
  assert.deepEqual(
    gladys.fake.discoveredDevices.map((device) => device.external_id),
    [UT_IC],
  );
  assert.match(gladys.fake.connectionStatus.message.en, /1 station\(s\), read every 30 s\.$/);
  // Trafikverket out of reach: the stations are known in /data, but the
  // departures and the messages fail: disconnected, with the reason.
  api.state.fail = 'network';
  await gladys.fake.configUpdated({ ...CONFIG });
  assert.deepEqual(
    gladys.fake.discoveredDevices.map((device) => device.external_id),
    [UT_IC, RTD],
  );
  assert.equal(gladys.fake.connectionStatus.connected, false);
  assert.match(
    gladys.fake.connectionStatus.message.en,
    /^Trafikverket cannot be reached \(ECONNREFUSED\)/,
  );
});
