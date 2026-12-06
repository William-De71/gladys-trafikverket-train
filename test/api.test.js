// The client of the Trafikverket open API, the stations, the departures, the
// messages, the configuration and the times: the pure modules, against the
// made-up answers of the fixtures (written after the documented shapes).

import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  createTrafikverketClient,
  errorOf,
  xml,
  departuresQuery,
  messagesQuery,
  REQUEST_BUDGET,
} from '../src/trafikverket-api.js';
import {
  stationOf,
  findStation,
  searchStations,
  fold,
  slug,
  signatureSlug,
} from '../src/stations.js';
import {
  parseTrvDate,
  parsePassages,
  terms,
  upcomingPassages,
  cancelledPassages,
} from '../src/departures.js';
import { parseDisruptions, stationTraffic, headline, titleOf } from '../src/disruptions.js';
import {
  normalizeConfig,
  readLanguage,
  readInterval,
  parseAddedStations,
  DEFAULT_INTERVAL,
  MAX_ADDED_STATIONS,
} from '../src/config.js';
import { formatTime, localClock, dateText, formatDay } from '../src/time.js';
import {
  fakeTrafikverket,
  valueOf,
  departure,
  disruption,
  NOW,
  TZ,
  KEY,
  STATIONS,
  DEPARTURES,
  DISRUPTIONS,
} from './helpers/fixtures.js';

const KNOWN = STATIONS.RESPONSE.RESULT[0].TrainStation.map(stationOf);
const RAW = DEPARTURES.RESPONSE.RESULT[0].TrainAnnouncement;
const MESSAGES = DISRUPTIONS.RESPONSE.RESULT[0].TrainStationMessage;
const nameOf = (signature) => KNOWN.find((station) => station.code === signature)?.name;
const STOCKHOLM = parsePassages(RAW, { nameOf });

test('the client posts one XML query with the key and reads the JSON answer', async () => {
  const fetch = fakeTrafikverket();
  const api = createTrafikverketClient({ apiKey: () => KEY, fetch, now: () => NOW });
  const stations = await api.stations();
  assert.equal(stations.length, KNOWN.length);
  assert.match(
    fetch.calls[0].body,
    /objecttype="TrainStation" namespace="rail\.infrastructure" schemaversion="1\.5"/,
  );
  assert.match(fetch.calls[0].body, /<EQ name="Advertised" value="true" \/>/);
  const departures = await api.departures('Cst');
  assert.equal(departures.length, 8);
  const [call] = fetch.calls.slice(-1);
  assert.equal(call.url, 'https://api.trafikinfo.trafikverket.se/v2/data.json');
  assert.equal(call.method, 'POST');
  assert.equal(call.headers['content-type'], 'text/xml; charset=utf-8');
  assert.equal(call.headers.accept, 'application/json');
  assert.match(call.headers['user-agent'], /^gladys-trafikverket-train\/\d/);
  assert.match(call.body, new RegExp(`^<REQUEST><LOGIN authenticationkey="${KEY}" />`));
  assert.match(
    call.body,
    /objecttype="TrainAnnouncement" namespace="rail\.trafficinfo" schemaversion="2\.0" limit="80" orderby="AdvertisedTimeAtLocation"/,
  );
  assert.equal(valueOf(call.body, 'ActivityType'), 'Avgang');
  assert.equal(valueOf(call.body, 'LocationSignature'), 'Cst');
  assert.match(call.body, /<EXISTS name="TimeAtLocation" value="false" \/>/);
  assert.match(call.body, /<IN name="Operator" value="ATRAIN" \/>/);
  assert.match(call.body, /<INCLUDE>EstimatedTimeAtLocation<\/INCLUDE>/);
  // Malmö C: the same text on its screens and in its announcements.
  assert.equal((await api.stationDisruptions('M')).length, 2);
  assert.match(
    fetch.calls.at(-1).body,
    /objecttype="TrainStationMessage" namespace="rail\.trafficinfo" schemaversion="1"/,
  );
  assert.equal(valueOf(fetch.calls.at(-1).body, 'LocationCode'), 'M');
  assert.equal((await api.disruptions()).length, 3);
  assert.equal(valueOf(fetch.calls.at(-1).body, 'MediaType'), 'Monitor');
  assert.equal(api.requests.total, 4);
  assert.equal(api.requests.byEndpoint.departures, 1);
});

test('every text entering the XML is escaped', () => {
  assert.equal(xml('A & "B" <C> \'D\''), 'A &amp; &quot;B&quot; &lt;C&gt; &apos;D&apos;');
  assert.equal(xml('a\u0000b\u001fc'), 'abc');
  const query = departuresQuery('Sö" /><EQ name="x" value="y');
  assert.equal(valueOf(query, 'LocationSignature'), 'Sö" /><EQ name="x" value="y');
  assert.doesNotMatch(query, /<EQ name="x"/);
  assert.match(messagesQuery({ signature: 'Cst' }), /<EQ name="LocationCode" value="Cst" \/>/);
  assert.match(messagesQuery({ network: true }), /<LT name="StartDateTime" value="\$now" \/>/);
});

test('the client tells a missing or refused key, the pause and the network apart', async () => {
  const fetch = fakeTrafikverket();
  let key = '';
  let clock = NOW;
  const api = createTrafikverketClient({ apiKey: () => key, fetch, now: () => clock });
  await assert.rejects(api.stations(), { kind: 'auth', message: 'no API key' });
  assert.equal(fetch.calls.length, 0, 'nothing is sent without a key');
  key = 'wrong';
  await assert.rejects(api.stations(), (err) => {
    assert.equal(err.kind, 'auth');
    assert.equal(err.status, 401);
    assert.equal(err.message, 'HTTP 401: Security: Invalid authentication');
    return true;
  });
  key = KEY;
  fetch.state.fail = 'network';
  await assert.rejects(api.departures('Cst'), { kind: 'unreachable', message: 'ECONNREFUSED' });
  fetch.state.fail = 503;
  await assert.rejects(api.departures('Cst'), { kind: 'busy', status: 503 });
  fetch.state.fail = 404;
  await assert.rejects(api.departures('Cst'), { kind: 'invalid' });
  fetch.state.fail = null;
  // An error inside a 200 answer (a query the API refuses) is invalid.
  const refusing = createTrafikverketClient({
    apiKey: () => KEY,
    now: () => clock,
    fetch: async () =>
      new Response(
        '{"RESPONSE":{"RESULT":[{"ERROR":{"SOURCE":"Request","MESSAGE":"Invalid query"}}]}}',
      ),
  });
  await assert.rejects(refusing.departures('Cst'), {
    kind: 'invalid',
    message: 'HTTP 200: Request: Invalid query',
  });
  // A 429 pauses the client: no request until the time Trafikverket asked for.
  const busy = createTrafikverketClient({
    apiKey: () => KEY,
    now: () => clock,
    fetch: async () =>
      new Response('Too Many Requests', { status: 429, headers: { 'retry-after': '30' } }),
  });
  await assert.rejects(busy.departures('Cst'), { kind: 'busy', status: 429 });
  await assert.rejects(busy.departures('Cst'), /Trafikverket asked to wait/);
  clock += 31000;
  await assert.rejects(busy.departures('Cst'), { kind: 'busy', message: 'HTTP 429' });
  // A query matching nothing: an empty RESULT entry.
  const empty = createTrafikverketClient({
    apiKey: () => KEY,
    now: () => clock,
    fetch: async () => new Response('{"RESPONSE":{"RESULT":[{}]}}'),
  });
  assert.deepEqual(await empty.departures('Cst'), []);
  assert.equal(errorOf({ RESPONSE: { RESULT: [{ ERROR: { MESSAGE: 'Nope' } }] } }), 'Nope');
  assert.equal(errorOf({ RESPONSE: { RESULT: [{ TrainStation: [] }] } }), null);
});

test('the client keeps under its own budget of requests', async () => {
  let clock = NOW;
  const api = createTrafikverketClient({
    apiKey: () => KEY,
    now: () => clock,
    fetch: async () => new Response('{"RESPONSE":{"RESULT":[{"TrainStation":[]}]}}'),
  });
  for (let i = 0; i < REQUEST_BUDGET; i += 1) {
    await api.stations();
  }
  await assert.rejects(api.stations(), { kind: 'busy' });
  assert.equal(api.requests.refused, 1);
  clock += 5 * 60 * 1000 + 1;
  await api.stations();
  assert.equal(api.requests.total, REQUEST_BUDGET + 1);
});

test('stations by signature, name, short name, official name or unique words', () => {
  const code = (typed) => findStation(KNOWN, typed)?.code ?? null;
  assert.equal(code('cst'), 'Cst');
  assert.equal(code('CST'), 'Cst');
  assert.equal(code('Stockholm C'), 'Cst');
  assert.equal(code('stockholms central'), 'Cst');
  assert.equal(code('sthlm södra'), 'Sst');
  assert.equal(code('Goteborg C'), 'G');
  assert.equal(code('gamlestaden'), 'Gas');
  assert.equal(code('söc'), 'Söc');
  assert.equal(code('soc'), null, 'a signature keeps its Swedish letters');
  assert.equal(code('Köpenhamn H'), 'Kb');
  // Three stations hold "Stockholm": ambiguous.
  assert.equal(code('stockholm'), null);
  assert.equal(code('Nowhere'), null);
  assert.equal(code(''), null);
  assert.deepEqual(
    searchStations(KNOWN, 'stockholm').map((station) => station.code),
    ['Cst', 'Sod', 'Sst'],
  );
  // Sweden first, then abroad.
  assert.deepEqual(
    searchStations(KNOWN, 'h')
      .map((station) => station.code)
      .slice(-1),
    ['Kb'],
  );
  assert.deepEqual(searchStations(KNOWN, 'g').map((station) => station.code)[0], 'G');
  assert.deepEqual(searchStations(KNOWN, ' '), []);
  assert.equal(fold('Göteborg Gamlestaden'), 'goteborg gamlestaden');
  assert.equal(slug('Göteborg | Alingsås', 12), 'goteborg-ali');
  assert.equal(signatureSlug('Sö'), 'soe');
  assert.equal(signatureSlug('Gä'), 'gae');
  assert.equal(signatureSlug('Lå'), 'laa');
  assert.equal(signatureSlug('Cst'), 'cst');
});

test('departures: the delay from the forecast, the platform change, the filters', () => {
  assert.equal(parseTrvDate('2026-12-07T09:24:00.000+01:00'), Date.parse('2026-12-07T08:24:00Z'));
  assert.equal(parseTrvDate('2026-12-07T08:24:00.000Z'), Date.parse('2026-12-07T08:24:00Z'));
  assert.equal(parseTrvDate('2026-12-07T09:24:00'), null, 'never a time without a zone');
  assert.equal(parseTrvDate('soon'), null);
  assert.equal(parseTrvDate(undefined), null);
  assert.equal(STOCKHOLM.length, 8);
  const karlstad = STOCKHOLM.find((passage) => passage.destination === 'Karlstad C');
  assert.deepEqual(
    {
      line: karlstad.line,
      number: karlstad.number,
      operator: karlstad.operator,
      delay: karlstad.delay,
      platform: karlstad.platform,
      planned: karlstad.plannedPlatform,
      changed: karlstad.platformChanged,
      via: karlstad.via,
      messages: karlstad.messages,
    },
    {
      line: 'SJ Regional',
      number: '3529',
      operator: 'SJ',
      delay: 8,
      platform: '15',
      planned: '',
      changed: true,
      via: ['Örebro C', 'Hallsberg', 'Laxå', 'Degerfors'],
      messages: ['Spårändrat', 'Bakre tågdel går endast till Hallsberg'],
    },
  );
  // Soonest first, on the forecast.
  assert.deepEqual(
    STOCKHOLM.slice(0, 3).map((passage) => passage.destination),
    ['Märsta', 'Södertälje C', 'Göteborg C'],
  );
  // A signature the station list does not know stays a signature.
  assert.equal(parsePassages([departure({ direction: 'Xyz' })], { nameOf })[0].destination, 'Xyz');
  const destinations = (filter) =>
    parsePassages(RAW, { ...filter, nameOf }).map((p) => p.destination);
  assert.deepEqual(destinations({ type: 'pendeltåg' }), [
    'Märsta',
    'Södertälje C',
    'Västerhaninge',
  ]);
  assert.equal(destinations({ type: 'SJ Snabbtåg | pendeltag' }).length, 4);
  // The operator works as a type.
  assert.equal(destinations({ type: 'sj' }).length, 5);
  // The direction: the destination or a station called at.
  assert.deepEqual(destinations({ direction: 'Hallsberg' }), ['Karlstad C']);
  // The train to Malmö C calls at Göteborg Gamlestaden.
  assert.deepEqual(destinations({ direction: 'göteborg | linköping' }), [
    'Göteborg C',
    'Linköping C',
    'Malmö C',
  ]);
  assert.deepEqual(destinations({ type: 'SJ Regional', direction: 'Norrköping' }), [
    'Linköping C',
    'Malmö C',
  ]);
  assert.deepEqual(destinations({ type: 'SJ Regional', direction: 'Kiruna' }), []);
  assert.deepEqual(terms(' Pendeltåg |, SJ '), ['pendeltag', 'sj']);
  // A cancelled train without a forecast.
  const [cancelled] = parsePassages([
    departure({ cancelled: true, actual: '', deviations: ['Inställt'] }),
  ]);
  assert.equal(cancelled.realtime, false);
  assert.equal(cancelled.delay, 0);
  assert.deepEqual(cancelled.messages, ['Inställt']);
  assert.deepEqual(upcomingPassages([cancelled], NOW), []);
  assert.deepEqual(cancelledPassages([cancelled], NOW), [cancelled]);
  // An early forecast: a negative delay, an uncertain one flagged.
  const [early] = parsePassages([
    { ...departure({ actual: '09:38' }), EstimatedTimeIsPreliminary: true },
  ]);
  assert.equal(early.delay, -2);
  assert.equal(early.preliminary, true);
});

test('messages: one per text, the screen first, the traffic of a station', () => {
  const all = parseDisruptions(MESSAGES);
  assert.deepEqual(
    all.map((entry) => [entry.id, entry.kind, entry.state, entry.stations]),
    [
      ['message:6068091', 'monitor', 'info', ['Hpbg']],
      ['message:7006841', 'monitor', 'info', ['Lp']],
      ['message:7008314', 'monitor', 'info', ['M']],
      ['message:7008291', 'sign', 'info', ['Lu']],
    ],
  );
  const [works] = all;
  assert.equal(headline(works), 'Banarbete mellan Hallsberg och Kil: ersättningsbussar');
  assert.equal(
    works.text,
    'Banarbete mellan Hallsberg och Kil: ersättningsbussar. Restiden blir längre.',
  );
  assert.equal(works.end, Date.parse('2026-12-07T08:30:00Z'));
  assert.equal(titleOf('Kort.'), 'Kort');
  assert.equal(titleOf('x'.repeat(200)).length, 140);
  // At 09:20 every one is under way.
  const traffic = stationTraffic(all, NOW);
  assert.equal(traffic.state, 'info');
  assert.equal(traffic.current.length, 4);
  assert.deepEqual(stationTraffic([], NOW), { state: 'normal', current: [], upcoming: [] });
  assert.equal(stationTraffic(null, NOW).state, 'unknown');
  // Later the works at Hallsberg are over; a message for tomorrow is coming.
  const later = Date.parse('2026-12-07T09:00:00Z');
  const tomorrow = parseDisruptions([
    disruption({
      Id: '9',
      StartDateTime: '2026-12-08T01:00:00.000+01:00',
      EndDateTime: '2026-12-08T05:00:00.000+01:00',
    }),
  ]);
  assert.deepEqual(
    stationTraffic([...all, ...tomorrow], later).upcoming.map((entry) => entry.id),
    ['message:9'],
  );
  assert.ok(!stationTraffic(all, later).current.some((entry) => entry.id === 'message:6068091'));
  // An open-ended message, line breaks and tags as plain text.
  const open = parseDisruptions([
    disruption({ EndDateTime: undefined, FreeText: 'Hiss ur funktion<br>spår 3.' }),
  ])[0];
  assert.deepEqual([open.end, open.text], [null, 'Hiss ur funktion spår 3.']);
  assert.deepEqual(parseDisruptions([{ Id: 1, FreeText: ' ' }, null, { FreeText: 'x' }]), []);
});

test('configuration: key, three stations, added stations, interval, language', () => {
  const config = normalizeConfig({
    api_key: ` ${KEY} `,
    station_1: ' Cst ',
    station_1_type: 'Pendeltåg',
    station_1_direction: 'Uppsala',
    station_2: '',
    station_3: 'Arlanda C',
    added_stations: [{ station: 'G', type: '', direction: 'Alingsås' }, { station: '' }],
    interval: '30',
    language: 'de',
  });
  assert.deepEqual(config, {
    apiKey: KEY,
    stations: [
      { slot: 1, added: null, station: 'Cst', type: 'Pendeltåg', direction: 'Uppsala' },
      { slot: 3, added: null, station: 'Arlanda C', type: '', direction: '' },
      { slot: null, added: 1, station: 'G', type: '', direction: 'Alingsås' },
    ],
    addedStations: [{ station: 'G', type: '', direction: 'Alingsås' }],
    interval: 30,
    language: 'de',
  });
  assert.deepEqual(normalizeConfig(), {
    apiKey: '',
    stations: [],
    addedStations: [],
    interval: DEFAULT_INTERVAL,
    language: 'auto',
  });
  assert.equal(readInterval('45'), DEFAULT_INTERVAL);
  assert.deepEqual(parseAddedStations('[{"station":"Cst"}]'), [
    { station: 'Cst', type: '', direction: '' },
  ]);
  assert.deepEqual(parseAddedStations('not json'), []);
  assert.equal(
    parseAddedStations(Array.from({ length: 20 }, () => ({ station: 'Cst' }))).length,
    MAX_ADDED_STATIONS,
  );
  assert.equal(readLanguage({ last_language: 'fr' }, 'en'), 'fr');
  assert.equal(readLanguage({ last_language: 'french' }, 'en'), 'en');
});

test('times in the timezone of the instance', () => {
  assert.equal(formatTime(NOW, TZ), '09:20');
  assert.equal(formatTime(NOW, 'UTC'), '08:20');
  assert.equal(formatTime(null, TZ), '');
  assert.deepEqual(localClock(NOW, TZ), { date: '2026-12-07', minutes: 560 });
  assert.equal(formatDay(NOW, TZ), '07/12');
  assert.equal(dateText(NOW + 3600000, NOW, TZ), '10:20');
  assert.equal(dateText(NOW + 24 * 3600000, NOW, TZ), '08/12 09:20');
  assert.equal(dateText(null, NOW, TZ), '');
});
