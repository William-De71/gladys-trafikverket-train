// -----------------------------------------------------------------------------
// The departures of a station -> its passages.
//
// Trafikverket answers one TrainAnnouncement per train leaving the station
// (`ActivityType` "Avgang"): its number (`AdvertisedTrainIdent`, the number
// of the ticket), its product (`ProductInformation`, "SJ Snabbtåg",
// "Pendeltåg", "Regional"…) and operator (`Operator`, "SJ", "MTRN"…), its
// destination and the stations it calls at next as signatures (`ToLocation`,
// `ViaToLocation`: "G", "Hpbg", named through the station list), the
// timetable (`AdvertisedTimeAtLocation`), the forecast
// (`EstimatedTimeAtLocation`, `EstimatedTimeIsPreliminary` when uncertain)
// and, once gone, the actual time (`TimeAtLocation`), the platform
// (`TrackAtLocation`: the one in use, Trafikverket gives no planned one),
// `Canceled`, and coded notes: `Deviation` ("Spårändrat", "Inställt",
// "Prognos osäker") and `OtherInformation` ("Ej påstigning", "Trevlig
// resa!"), in Swedish. Dates carry their offset
// ("2026-09-02T06:21:00.000+02:00").
// The delay is the gap between the forecast (or the actual time) and the
// timetable: Trafikverket gives no other.
// -----------------------------------------------------------------------------

import { fold } from './stations.js';

const MESSAGE_MAX = 300;
// A deviation telling the platform changed ("Spårändrat", "Ändrat spår").
const TRACK_CHANGED = /sp[åa]r\s*[äa]ndr|[äa]ndrat\s+sp[åa]r/i;

/**
 * @description Read a date of Trafikverket.
 * @param {unknown} value - "2026-09-02T06:21:00.000+02:00", or a UTC "…Z".
 * @returns {number|null} The instant (ms), null when absent, invalid or
 * without a zone.
 * @example
 * parseTrvDate('2026-09-02T06:21:00.000+02:00'); // -> Date.parse('2026-09-02T04:21:00Z')
 */
function parseTrvDate(value) {
  if (typeof value !== 'string' || !/(Z|[+-]\d{2}:?\d{2})$/.test(value)) {
    return null;
  }
  const instant = Date.parse(value.replace(/([+-]\d{2})(\d{2})$/, '$1:$2'));
  return Number.isFinite(instant) ? instant : null;
}

/**
 * @description The descriptions of a list of `{ Code, Description }`.
 * @param {unknown} list - The list.
 * @returns {string[]} The descriptions, trimmed, without repeats.
 */
const descriptions = (list) => [
  ...new Set(
    (Array.isArray(list) ? list : [])
      .map((entry) => String(entry?.Description ?? '').trim())
      .filter(Boolean),
  ),
];

/**
 * @description The signatures of a list of locations, in their order.
 * @param {unknown} list - `[{ LocationName, Priority, Order }]`.
 * @returns {string[]} The signatures.
 */
const signatures = (list) =>
  (Array.isArray(list) ? list : [])
    .filter((entry) => entry && typeof entry.LocationName === 'string')
    .slice()
    .sort((a, b) => (Number(a.Order) || 0) - (Number(b.Order) || 0))
    .map((entry) => entry.LocationName.trim())
    .filter(Boolean);

/**
 * @description Split a typed list ("Pendeltåg | SJ", "Uppsala | Märsta").
 * @param {string} value - The typed text.
 * @returns {string[]} The folded alternatives.
 * @example
 * terms('Pendeltåg | SJ'); // -> ['pendeltag', 'sj']
 */
function terms(value) {
  return String(value ?? '')
    .split(/[|,;]/)
    .map(fold)
    .filter(Boolean);
}

/**
 * @description The names a train type answers to.
 * @param {object} passage - A passage.
 * @returns {string[]} Folded: "sj snabbtag", "sj", "pendeltag".
 */
const typeNames = (passage) =>
  [passage.category, passage.categoryName, passage.productName, passage.operator]
    .map(fold)
    .filter(Boolean);

/**
 * @description One departure of the API -> a passage.
 * @param {object} raw - The TrainAnnouncement.
 * @param {Function} [nameOf] - `(signature) => string`: the name of a station.
 * @returns {object|null} The passage, null without a planned time.
 */
function passageOf(raw, nameOf = (signature) => signature) {
  const scheduled = parseTrvDate(raw?.AdvertisedTimeAtLocation);
  if (scheduled === null) {
    return null;
  }
  const actual = parseTrvDate(raw.TimeAtLocation) ?? parseTrvDate(raw.EstimatedTimeAtLocation);
  const [product = ''] = descriptions(raw.ProductInformation);
  const deviations = descriptions(raw.Deviation);
  const number = String(raw.AdvertisedTrainIdent ?? '').trim();
  const platform = String(raw.TrackAtLocation ?? '').trim();
  const platformChanged = Boolean(platform) && deviations.some((text) => TRACK_CHANGED.test(text));
  const name = (signature) => String(nameOf(signature) || signature).trim();
  return {
    trip: `${number || product}|${scheduled}`,
    number,
    category: product,
    categoryName: product,
    productName: number,
    operator: String(raw.Operator ?? '').trim(),
    // The label of the boards: the product, "Pendeltåg".
    line: product || number,
    destination: signatures(raw.ToLocation).map(name).join(' / '),
    via: signatures(raw.ViaToLocation).map(name),
    at: actual ?? scheduled,
    scheduled,
    realtime: actual !== null,
    preliminary: raw.EstimatedTimeIsPreliminary === true,
    delay: actual !== null ? Math.round((actual - scheduled) / 60000) : 0,
    cancelled: raw.Canceled === true,
    platform,
    // Trafikverket gives the platform in use only: a change is told by a
    // deviation, and then the planned one is unknown.
    plannedPlatform: platformChanged ? '' : platform,
    platformChanged,
    messages: [...deviations, ...descriptions(raw.OtherInformation)]
      .filter((text, index, all) => all.indexOf(text) === index)
      .map((message) => message.slice(0, MESSAGE_MAX)),
  };
}

/**
 * @description The passages of a station, soonest first.
 * @param {object[]} departures - The answer of the departures.
 * @param {object} [filter] - `{ type, direction, nameOf }`: the optional
 * train types or operators ("Pendeltåg", "SJ | Mälartåg"), destinations or
 * calling stations ("Uppsala | Märsta"), and the names of the signatures.
 * @returns {object[]} The passages, cancelled ones included.
 */
function parsePassages(departures, { type = '', direction = '', nameOf } = {}) {
  const types = terms(type);
  const places = terms(direction);
  return (Array.isArray(departures) ? departures : [])
    .map((raw) => passageOf(raw, nameOf))
    .filter(Boolean)
    .filter((passage) => types.length === 0 || typeNames(passage).some((n) => types.includes(n)))
    .filter((passage) => {
      if (places.length === 0) {
        return true;
      }
      const names = [passage.destination, ...passage.via].map(fold);
      return places.some((place) => names.some((name) => ` ${name} `.includes(` ${place}`)));
    })
    .sort((a, b) => a.at - b.at);
}

/**
 * @description The minutes left before a passage.
 * @param {object} passage - The passage.
 * @param {number} now - Now (ms).
 * @returns {number} Whole minutes (rounded down, like the screens).
 */
function minutesLeft(passage, now) {
  return Math.max(0, Math.floor((passage.at - now) / 60000));
}

/**
 * @description The passages not gone yet, cancelled ones left out.
 * @param {object[]} passages - The passages.
 * @param {number} now - Now (ms).
 * @returns {object[]} The passages to come.
 */
const upcomingPassages = (passages, now) =>
  passages.filter((passage) => !passage.cancelled && passage.at > now - 30000);

/**
 * @description The cancelled passages not gone yet.
 * @param {object[]} passages - The passages.
 * @param {number} now - Now (ms).
 * @returns {object[]} The cancelled passages to come.
 */
const cancelledPassages = (passages, now) =>
  passages.filter((passage) => passage.cancelled && passage.scheduled > now - 30000);

/**
 * @description Who a passage is, across readings: type and destination.
 * @param {object} passage - The passage.
 * @returns {string} "Pendeltåg|uppsala c".
 */
const routeOf = (passage) => `${passage.line}|${fold(passage.destination)}`;

export {
  parseTrvDate,
  descriptions,
  signatures,
  terms,
  passageOf,
  parsePassages,
  minutesLeft,
  upcomingPassages,
  cancelledPassages,
  routeOf,
};
