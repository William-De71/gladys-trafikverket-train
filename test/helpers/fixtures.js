// A fake Trafikverket open API for the tests, served through the `fetch`
// option of the integration. Its answers are MADE UP, written after the
// documented shapes (pytrafikverket, tagradar): the integration was never run
// against a real key. A Monday morning at Stockholm C, 2026-12-07 around
// 09:20; the messages of a few stations; a few stations. Tests never touch
// the network.

import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// 2026-12-07 09:20:30 in Stockholm: before the departures of the fixture.
const NOW = Date.parse('2026-12-07T08:20:30Z');
const TZ = 'Europe/Stockholm';
const KEY = '0123456789abcdef0123456789abcdef';

const fixture = (name) =>
  JSON.parse(readFileSync(new URL(`../fixtures/${name}`, import.meta.url), 'utf8'));
const STATIONS = fixture('stations.json');
const DEPARTURES = fixture('departures.json');
const DISRUPTIONS = fixture('messages.json');

const silent = { info() {}, warn() {}, error() {}, debug() {} };

/**
 * @description A temporary path for the file kept in /data.
 * @returns {string} The path (its directory exists, the file does not).
 */
const storePath = () => join(mkdtempSync(join(tmpdir(), 'trv-')), 'trafikverket-train.json');

const clone = (value) => JSON.parse(JSON.stringify(value));

/**
 * @description A Stockholm time of the day of the fixtures, as Trafikverket writes it.
 * @param {string} time - "09:42".
 * @returns {string} "2026-12-07T09:42:00.000+01:00".
 */
const trvDate = (time) => `2026-12-07T${time.length === 5 ? `${time}:00` : time}.000+01:00`;

/**
 * @description A departure (TrainAnnouncement), as the API writes it.
 * @param {object} [options] - What differs from the SJ Regional 3540 to
 * Gävle C via Uppsala C and Tierp, leaving at 09:40 from platform 18, on time.
 * @returns {object} The departure.
 */
function departure({
  at = '09:40',
  actual = at,
  track = '18',
  cancelled = false,
  direction = 'Gä',
  product = 'SJ Regional',
  operator = 'SJ',
  number = '3540',
  via = ['U', 'Tp'],
  deviations = [],
  messages = [],
} = {}) {
  return {
    ActivityId: `1500adde-0000-4000-8000-${number.padStart(12, '0')}`,
    Advertised: true,
    AdvertisedTimeAtLocation: trvDate(at),
    AdvertisedTrainIdent: number,
    Canceled: cancelled,
    Deviation: deviations.map((Description) => ({ Code: 'ANA000', Description })),
    ...(actual
      ? { EstimatedTimeAtLocation: trvDate(actual), EstimatedTimeIsPreliminary: false }
      : {}),
    Operator: operator,
    OtherInformation: messages.map((Description) => ({ Code: 'ONA000', Description })),
    ProductInformation: [{ Code: 'PNA000', Description: product }],
    ToLocation: [{ LocationName: direction, Priority: 1, Order: 0 }],
    ...(track ? { TrackAtLocation: track } : {}),
    ViaToLocation: via.map((LocationName, Order) => ({ LocationName, Priority: 1, Order })),
  };
}

/**
 * @description A message of a station (TrainStationMessage), as the API writes it.
 * @param {object} [fields] - What differs from a signal failure notice on the
 * screens of Stockholm C, from 09:00 to 11:00.
 * @returns {object} The message.
 */
function disruption(fields = {}) {
  return {
    Id: '7100001',
    MediaType: 'Monitor',
    LocationCode: 'Cst',
    StartDateTime: trvDate('09:00'),
    EndDateTime: trvDate('11:00'),
    FreeText:
      'Signalfel mellan Stockholm C och Uppsala C. Räkna med förseningar till omkring 11:00.',
    Status: 'Normal',
    Deleted: false,
    ModifiedTime: '2026-12-07T07:55:00.000Z',
    ...fields,
  };
}

/**
 * @description The value of the first condition on a field in an XML query.
 * @param {string} body - The XML.
 * @param {string} name - The field.
 * @returns {string|null} Its value, unescaped.
 */
function valueOf(body, name) {
  const found = new RegExp(`<EQ name="${name}" value="([^"]*)"`).exec(body);
  return found
    ? found[1]
        .replace(/&quot;/g, '"')
        .replace(/&apos;/g, "'")
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&amp;/g, '&')
    : null;
}

/**
 * @description The fake API.
 * @returns {Function} A fetch function, with `.calls` and `.state`.
 */
function fakeTrafikverket() {
  const state = {
    key: KEY,
    stations: clone(STATIONS.RESPONSE.RESULT[0].TrainStation),
    departures: { Cst: clone(DEPARTURES.RESPONSE.RESULT[0].TrainAnnouncement) },
    disruptions: clone(DISRUPTIONS.RESPONSE.RESULT[0].TrainStationMessage),
    // 'network', or an HTTP status, for every request; a signature fails alone.
    fail: null,
    failStation: null,
  };
  const calls = [];

  const json = (body, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { 'content-type': 'application/json; charset=utf-8' },
    });
  const result = (objecttype, list) => json({ RESPONSE: { RESULT: [{ [objecttype]: list }] } });

  /**
   * @description The fetch function.
   * @param {string} url - The URL.
   * @param {object} [init] - The request options.
   * @returns {Promise<Response>} The answer.
   */
  async function fetchFn(url, init = {}) {
    const body = String(init.body ?? '');
    const objecttype = /objecttype="(\w+)"/.exec(body)?.[1] ?? '';
    const key = /authenticationkey="([^"]*)"/.exec(body)?.[1] ?? '';
    const station = valueOf(body, 'LocationSignature') ?? valueOf(body, 'LocationCode');
    calls.push({ url, objecttype, station, body, headers: init.headers, method: init.method });
    if (state.fail === 'network') {
      throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNREFUSED' } });
    }
    if (typeof state.fail === 'number') {
      return new Response('Service Unavailable', { status: state.fail });
    }
    if (key !== state.key) {
      return json(
        {
          RESPONSE: {
            RESULT: [{ ERROR: { SOURCE: 'Security', MESSAGE: 'Invalid authentication' } }],
          },
        },
        401,
      );
    }
    if (objecttype === 'TrainStation') {
      return result('TrainStation', state.stations);
    }
    if (objecttype === 'TrainAnnouncement') {
      if (state.failStation === station) {
        return new Response('Bad Gateway', { status: 502 });
      }
      return result('TrainAnnouncement', state.departures[station] ?? []);
    }
    if (objecttype === 'TrainStationMessage') {
      if (valueOf(body, 'MediaType') === 'Monitor') {
        return result(
          'TrainStationMessage',
          state.disruptions.filter((entry) => entry.MediaType === 'Monitor'),
        );
      }
      return result(
        'TrainStationMessage',
        state.disruptions.filter((entry) => entry.LocationCode === station),
      );
    }
    return json(
      { RESPONSE: { RESULT: [{ ERROR: { SOURCE: 'Request', MESSAGE: 'Unknown objecttype' } }] } },
      400,
    );
  }
  fetchFn.calls = calls;
  fetchFn.state = state;
  return fetchFn;
}

/**
 * @description A minimal Gladys client for the pure builders.
 */
const fakeGladys = {
  externalIds: (type, id) => ({
    device: `ext:trafikverket-train:${type}:${id}`,
    feature: (key) => `ext:trafikverket-train:${type}:${id}:${key}`,
  }),
};

export {
  NOW,
  TZ,
  KEY,
  STATIONS,
  DEPARTURES,
  DISRUPTIONS,
  silent,
  storePath,
  trvDate,
  departure,
  disruption,
  fakeTrafikverket,
  valueOf,
  fakeGladys,
};
