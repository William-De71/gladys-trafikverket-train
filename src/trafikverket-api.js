// -----------------------------------------------------------------------------
// HTTP client of the open API of Trafikverket, the Swedish Transport
// Administration: https://data.trafikverket.se. A free personal key (register
// on the data portal of Trafikverket), sent in the `LOGIN` element of each
// request; without it, or with a wrong one, the API answers 401
// `{"RESPONSE":{"RESULT":[{"ERROR":{"SOURCE":"Security","MESSAGE":"Invalid authentication"}}]}}`.
// The data are under CC0.
//
// Every call is ONE `POST https://api.trafikinfo.trafikverket.se/v2/data.json`
// whose body is an XML query (`<REQUEST><LOGIN/><QUERY>…</QUERY></REQUEST>`);
// the answer is JSON: `{ RESPONSE: { RESULT: [{ <objecttype>: [...] }] } }`.
// Object types used (namespace, schema version):
//   TrainStation         rail.infrastructure 1.5  every advertised station
//                                                 (signature "Cst", names),
//                                                 read weekly;
//   TrainAnnouncement    rail.trafficinfo 2.0     the departures of one
//                                                 station (`ActivityType`
//                                                 "Avgang"), real time: one
//                                                 request per station;
//   TrainStationMessage  rail.trafficinfo 1       the messages of the screens,
//                                                 platform signs and
//                                                 announcements of a station
//                                                 (the older TrainMessage is
//                                                 no longer served).
// The versions come from pytrafikverket 2.0.0 (August 2026: TrainAnnouncement
// moved to schema 2.0 in the namespace rail.trafficinfo) and from tagradar
// (December 2026); the integration was never run against a real key.
// Every text entering the XML is escaped. Trafikverket publishes no quota:
// the client keeps its own budget all the same, and pauses after a 429.
// -----------------------------------------------------------------------------

import { readFileSync } from 'node:fs';

const API_URL =
  process.env.TRAFIKVERKET_API_URL || 'https://api.trafikinfo.trafikverket.se/v2/data.json';
const TIMEOUT_MS = 20000;
// The answer of a station board is a few tens of KB; the station list less
// than a MB. Anything far bigger is not an answer of the API.
const MAX_BYTES = 4 * 1024 * 1024;
const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const USER_AGENT = `gladys-trafikverket-train/${version} (+https://github.com/William-De71/gladys-trafikverket-train)`;
const REQUEST_WINDOW_MS = 5 * 60 * 1000;
// Thirteen stations a minute plus their messages stay far below.
const REQUEST_BUDGET = 150;
// After a 429 without Retry-After, the API is left alone this long.
const BUSY_PAUSE_MS = 60 * 1000;
// Operators whose passenger stops are not "Advertised" (the Arlanda Express).
const UNADVERTISED_PASSENGER_OPERATORS = ['ATRAIN'];
const SCHEMAS = {
  TrainStation: { namespace: 'rail.infrastructure', version: '1.5' },
  TrainAnnouncement: { namespace: 'rail.trafficinfo', version: '2.0' },
  TrainStationMessage: { namespace: 'rail.trafficinfo', version: '1' },
};
// The fields asked (`INCLUDE`): the answer stays small.
const STATION_FIELDS = [
  'AdvertisedLocationName',
  'AdvertisedShortLocationName',
  'OfficialLocationName',
  'LocationSignature',
  'CountryCode',
  'Deleted',
];
const DEPARTURE_FIELDS = [
  'ActivityId',
  'Advertised',
  'AdvertisedTimeAtLocation',
  'AdvertisedTrainIdent',
  'Canceled',
  'Deleted',
  'Deviation',
  'EstimatedTimeAtLocation',
  'EstimatedTimeIsPreliminary',
  'Operator',
  'OtherInformation',
  'ProductInformation',
  'TimeAtLocation',
  'ToLocation',
  'TrackAtLocation',
  'ViaToLocation',
];
const MESSAGE_FIELDS = [
  'Id',
  'MediaType',
  'LocationCode',
  'StartDateTime',
  'EndDateTime',
  'FreeText',
  'Status',
  'Deleted',
  'ModifiedTime',
];
// The departures asked: from two hours ago (a late train keeps its
// timetable) to six hours ahead, trains already gone left out.
const DEPARTURES_FROM = '$dateadd(-0.02:00:00)';
const DEPARTURES_TO = '$dateadd(0.06:00:00)';
const DEPARTURES_LIMIT = 80;
const MESSAGES_LIMIT = 100;
const NETWORK_MESSAGES_LIMIT = 200;

const ENDPOINTS = {
  STATIONS: 'stations',
  DEPARTURES: 'departures',
  STATION_DISRUPTIONS: 'station_messages',
  DISRUPTIONS: 'network_messages',
};

class TrafikverketError extends Error {
  /**
   * @param {string} kind - `auth` (no key or a refused one), `busy`,
   * `unreachable` or `invalid`.
   * @param {string} message - The detail.
   * @param {object} [extra] - `{ status }`.
   */
  constructor(kind, message, { status = null } = {}) {
    super(message);
    this.name = 'TrafikverketError';
    this.kind = kind;
    this.status = status;
  }
}

/**
 * @description Escape a text for the XML of a query (attribute or element).
 * @param {unknown} value - The text.
 * @returns {string} The escaped text, control characters dropped.
 * @example
 * xml('A & "B"'); // -> 'A &amp; &quot;B&quot;'
 */
function xml(value) {
  return (
    String(value ?? '')
      // eslint-disable-next-line no-control-regex
      .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;')
  );
}

/**
 * @description One filter element.
 * @param {string} op - `EQ`, `GT`, `LT`, `IN`, `EXISTS`…
 * @param {string} name - The field.
 * @param {unknown} value - The value.
 * @returns {string} `<EQ name="…" value="…" />`.
 */
const cond = (op, name, value) => `<${op} name="${xml(name)}" value="${xml(value)}" />`;

/**
 * @description One QUERY element.
 * @param {string} objecttype - A key of SCHEMAS.
 * @param {object} options - `{ filter, fields, limit, orderby }`.
 * @returns {string} The XML of the query.
 */
function query(objecttype, { filter = '', fields = [], limit = null, orderby = null }) {
  const { namespace, version: schemaversion } = SCHEMAS[objecttype];
  const attributes = [
    `objecttype="${objecttype}"`,
    `namespace="${namespace}"`,
    `schemaversion="${schemaversion}"`,
    limit ? `limit="${Number(limit)}"` : '',
    orderby ? `orderby="${xml(orderby)}"` : '',
  ].filter(Boolean);
  return (
    `<QUERY ${attributes.join(' ')}>` +
    `<FILTER>${filter}</FILTER>` +
    fields.map((field) => `<INCLUDE>${xml(field)}</INCLUDE>`).join('') +
    `</QUERY>`
  );
}

/**
 * @description A whole request.
 * @param {string} key - The API key.
 * @param {string} body - The QUERY element(s).
 * @returns {string} The XML sent.
 */
const request = (key, body) =>
  `<REQUEST><LOGIN authenticationkey="${xml(key)}" />${body}</REQUEST>`;

/**
 * @description The query of the departures of a station.
 * @param {string} signature - Its signature ("Cst").
 * @returns {string} The QUERY element.
 */
function departuresQuery(signature) {
  return query('TrainAnnouncement', {
    filter:
      '<AND>' +
      cond('EQ', 'ActivityType', 'Avgang') +
      cond('EQ', 'LocationSignature', signature) +
      '<OR>' +
      cond('EQ', 'Advertised', 'true') +
      cond('IN', 'Operator', UNADVERTISED_PASSENGER_OPERATORS.join(',')) +
      '</OR>' +
      cond('GT', 'AdvertisedTimeAtLocation', DEPARTURES_FROM) +
      cond('LT', 'AdvertisedTimeAtLocation', DEPARTURES_TO) +
      cond('EXISTS', 'TimeAtLocation', 'false') +
      '</AND>',
    fields: DEPARTURE_FIELDS,
    limit: DEPARTURES_LIMIT,
    orderby: 'AdvertisedTimeAtLocation',
  });
}

/**
 * @description The query of the messages of stations, those not over.
 * @param {object} options - `{ signature }` for one station, `{ network: true }`
 * for the screens of every station.
 * @returns {string} The QUERY element.
 */
function messagesQuery({ signature = null, network = false }) {
  return query('TrainStationMessage', {
    filter:
      '<AND>' +
      (network ? cond('EQ', 'MediaType', 'Monitor') : cond('EQ', 'LocationCode', signature)) +
      cond('EQ', 'Deleted', 'false') +
      '<OR>' +
      cond('GT', 'EndDateTime', '$now') +
      cond('EXISTS', 'EndDateTime', 'false') +
      '</OR>' +
      (network ? cond('LT', 'StartDateTime', '$now') : '') +
      '</AND>',
    fields: MESSAGE_FIELDS,
    limit: network ? NETWORK_MESSAGES_LIMIT : MESSAGES_LIMIT,
    orderby: 'StartDateTime desc',
  });
}

/**
 * @description The error of an answer, when it holds one.
 * @param {unknown} body - The JSON answer.
 * @returns {string|null} "Security: Invalid authentication", null without error.
 */
function errorOf(body) {
  const results = body?.RESPONSE?.RESULT;
  const found = Array.isArray(results) ? results.find((result) => result?.ERROR) : null;
  if (!found) {
    return null;
  }
  const { SOURCE: source, MESSAGE: message } = found.ERROR;
  return [source, message].filter(Boolean).map(String).join(': ').split('\n')[0].slice(0, 160);
}

/**
 * @description A client of the open API of Trafikverket.
 * @param {object} options - Options.
 * @param {Function} options.apiKey - `() => string`: the key, read at each call.
 * @param {Function} [options.fetch] - The fetch function (tests).
 * @param {Function} [options.now] - `() => number` in ms.
 * @param {string} [options.url] - The endpoint (tests, end-to-end runs).
 * @returns {object} The methods, and `requests` for the diagnostic.
 */
function createTrafikverketClient({
  apiKey,
  fetch: fetchFn = globalThis.fetch,
  now = () => Date.now(),
  url = API_URL,
}) {
  const requests = { total: 0, byEndpoint: {}, failed: 0, last: null, refused: 0 };
  let window = [];
  let busyUntil = 0;

  /**
   * @description Count a request in the window, or refuse it.
   * @param {string} endpoint - ENDPOINTS.
   */
  function take(endpoint) {
    const current = now();
    if (current < busyUntil) {
      requests.refused += 1;
      throw new TrafikverketError('busy', `${endpoint}: Trafikverket asked to wait`, {
        status: 429,
      });
    }
    window = window.filter((at) => at > current - REQUEST_WINDOW_MS);
    if (window.length >= REQUEST_BUDGET) {
      requests.refused += 1;
      throw new TrafikverketError('busy', `${endpoint}: ${REQUEST_BUDGET} requests in 5 minutes`);
    }
    window.push(current);
    requests.total += 1;
    requests.byEndpoint[endpoint] = (requests.byEndpoint[endpoint] ?? 0) + 1;
    requests.last = current;
  }

  /**
   * @description Read a body, bounded.
   * @param {Response} response - The answer.
   * @returns {Promise<string>} The text.
   */
  async function bodyOf(response) {
    const declared = Number(response.headers?.get?.('content-length'));
    if (Number.isFinite(declared) && declared > MAX_BYTES) {
      throw new TrafikverketError('invalid', `answer of ${declared} bytes`);
    }
    const text = await response.text();
    if (text.length > MAX_BYTES) {
      throw new TrafikverketError('invalid', `answer of ${text.length} characters`);
    }
    return text;
  }

  /**
   * @description Send one query.
   * @param {string} endpoint - ENDPOINTS, for the counters.
   * @param {string} objecttype - The object type asked.
   * @param {string} body - The QUERY element.
   * @returns {Promise<object[]>} The objects of the answer.
   */
  async function call(endpoint, objecttype, body) {
    const key = String(apiKey() ?? '').trim();
    if (!key) {
      throw new TrafikverketError('auth', 'no API key');
    }
    take(endpoint);
    let response;
    try {
      response = await fetchFn(url, {
        method: 'POST',
        headers: {
          'content-type': 'text/xml; charset=utf-8',
          accept: 'application/json',
          'user-agent': USER_AGENT,
        },
        body: request(key, body),
        redirect: 'error',
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (err) {
      requests.failed += 1;
      throw new TrafikverketError('unreachable', err.cause?.code ?? err.message);
    }
    let text;
    try {
      text = await bodyOf(response);
    } catch (err) {
      requests.failed += 1;
      if (err instanceof TrafikverketError) {
        throw err;
      }
      throw new TrafikverketError('unreachable', err.message, { status: response.status });
    }
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {
      // Not JSON: the status tells.
    }
    const detail = errorOf(json);
    if (!response.ok || detail) {
      requests.failed += 1;
      const message = `HTTP ${response.status}${detail ? `: ${detail}` : ''}`;
      let kind = 'unreachable';
      if (response.status === 401 || response.status === 403 || /^Security\b/.test(detail ?? '')) {
        kind = 'auth';
      } else if (response.status === 429) {
        kind = 'busy';
        const wait = Number(response.headers?.get?.('retry-after'));
        busyUntil = now() + (Number.isFinite(wait) && wait > 0 ? wait * 1000 : BUSY_PAUSE_MS);
      } else if (response.status === 503) {
        kind = 'busy';
      } else if ((response.status >= 400 && response.status < 500) || detail) {
        kind = 'invalid';
      }
      throw new TrafikverketError(kind, message, { status: response.status });
    }
    const result = json?.RESPONSE?.RESULT?.[0];
    if (!result || typeof result !== 'object') {
      throw new TrafikverketError('invalid', `${endpoint}: no RESULT`);
    }
    // A query matching nothing answers `{}`: an empty list.
    const list = result[objecttype] ?? [];
    if (!Array.isArray(list)) {
      throw new TrafikverketError('invalid', `${endpoint}: not a list`);
    }
    return list.filter((entry) => entry && typeof entry === 'object' && entry.Deleted !== true);
  }

  return {
    requests,
    /**
     * @description Every advertised station.
     * @returns {Promise<object[]>} `[{ LocationSignature, AdvertisedLocationName,
     * AdvertisedShortLocationName, OfficialLocationName, CountryCode }]`.
     */
    stations: async () =>
      call(
        ENDPOINTS.STATIONS,
        'TrainStation',
        query('TrainStation', {
          filter: cond('EQ', 'Advertised', 'true'),
          fields: STATION_FIELDS,
          limit: 5000,
        }),
      ),
    /**
     * @description The next departures of one station, cancelled trains included.
     * @param {string} signature - Its signature ("Cst").
     * @returns {Promise<object[]>} The TrainAnnouncement objects, soonest first.
     */
    departures: async (signature) =>
      call(ENDPOINTS.DEPARTURES, 'TrainAnnouncement', departuresQuery(signature)),
    /**
     * @description The messages of one station not over yet.
     * @param {string} signature - Its signature ("Cst").
     * @returns {Promise<object[]>} The TrainStationMessage objects.
     */
    stationDisruptions: async (signature) =>
      call(ENDPOINTS.STATION_DISRUPTIONS, 'TrainStationMessage', messagesQuery({ signature })),
    /**
     * @description The messages of the station screens under way, every station.
     * @returns {Promise<object[]>} The TrainStationMessage objects.
     */
    disruptions: async () =>
      call(ENDPOINTS.DISRUPTIONS, 'TrainStationMessage', messagesQuery({ network: true })),
  };
}

export {
  API_URL,
  USER_AGENT,
  ENDPOINTS,
  SCHEMAS,
  REQUEST_BUDGET,
  REQUEST_WINDOW_MS,
  TrafikverketError,
  xml,
  query,
  request,
  departuresQuery,
  messagesQuery,
  errorOf,
  createTrafikverketClient,
};
