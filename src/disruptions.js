// -----------------------------------------------------------------------------
// The messages of Trafikverket about a station (TrainStationMessage), read
// every 5 minutes for each followed station: the free texts of its screens
// (`MediaType` "Monitor": the long notices, a disruption, works, replacement
// buses), of its announcements ("Utrop") and of its platform signs
// ("Plattformsskylt"), each with a period (`StartDateTime`, `EndDateTime`,
// none when open-ended), in Swedish. The same text often comes on several
// media: it is kept once, the screen first.
//
// Trafikverket gives these messages no severity nor cause: one under way
// makes the station `info`, never more. States of a station, from the
// mildest: `unknown` (nothing read yet), `normal`, `info` (`disrupted` and
// `major` are kept for the scale of the widgets, never given today).
// -----------------------------------------------------------------------------

import { parseTrvDate } from './departures.js';
import { MINUTE_MS } from './time.js';

const KINDS = { MONITOR: 'monitor', ANNOUNCEMENT: 'announcement', SIGN: 'sign' };
const MEDIA = { monitor: KINDS.MONITOR, utrop: KINDS.ANNOUNCEMENT, plattformsskylt: KINDS.SIGN };
const STATES = ['unknown', 'normal', 'info', 'disrupted', 'major'];
const SERIOUS = ['disrupted', 'major'];
// Messages starting this soon are shown as coming.
const UPCOMING_MS = 3 * 24 * 60 * MINUTE_MS;
const TEXT_MAX = 2000;
const TITLE_MAX = 140;

/**
 * @description A plain text: no tags, spaces squeezed.
 * @param {unknown} value - The text.
 * @param {number} [max] - Its longest length.
 * @returns {string} The text.
 */
function plainText(value, max = TEXT_MAX) {
  return String(value ?? '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/[\s\u00a0]+/g, ' ')
    .trim()
    .slice(0, max);
}

/**
 * @description The first sentence of a text, for a title.
 * @param {string} text - The text.
 * @returns {string} At most TITLE_MAX characters.
 */
function titleOf(text) {
  const sentence = text.split(/(?<=[.!?])\s+/)[0] ?? '';
  const title = sentence.length <= TITLE_MAX ? sentence : `${sentence.slice(0, TITLE_MAX - 1)}…`;
  return title.replace(/\.$/, '');
}

/**
 * @description What is kept of a message.
 * @param {object} raw - A TrainStationMessage of the API.
 * @returns {object|null} `{ id, kind, state, active, title, text, start, end,
 * stations }`, null when unreadable or empty.
 */
function disruptionOf(raw) {
  const text = plainText(String(raw?.FreeText ?? '').replace(/<br\s*\/?>/gi, ' '));
  if (!text || raw.Id === undefined || raw.Id === null) {
    return null;
  }
  const kind = MEDIA[String(raw.MediaType ?? '').toLowerCase()] ?? KINDS.MONITOR;
  return {
    id: `message:${raw.Id}`,
    kind,
    state: 'info',
    active: true,
    title: titleOf(text),
    text,
    start: parseTrvDate(raw.StartDateTime),
    end: parseTrvDate(raw.EndDateTime),
    stations: [String(raw.LocationCode ?? '').trim()].filter(Boolean),
  };
}

/**
 * @description A text folded to tell repeats: no case, no space, no punctuation.
 * @param {string} text - The text.
 * @returns {string} The folded text.
 */
const sameText = (text) => text.toLowerCase().replace(/[\s\p{P}]+/gu, '');

/**
 * @description Read a list of messages.
 * @param {object[]} list - The answer of the API.
 * @returns {object[]} The messages, unreadable ones left out, a text repeated
 * on several media or stations kept once (the screen first).
 */
function parseDisruptions(list) {
  const order = [KINDS.MONITOR, KINDS.ANNOUNCEMENT, KINDS.SIGN];
  const read = (Array.isArray(list) ? list : [])
    .map(disruptionOf)
    .filter(Boolean)
    .sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind));
  const seen = new Map();
  for (const message of read) {
    const key = sameText(message.text);
    const kept = seen.get(key);
    if (kept) {
      // One text on the screens of several stations: one message for them all.
      kept.stations = [...new Set([...kept.stations, ...message.stations])];
    } else {
      seen.set(key, message);
    }
  }
  return [...seen.values()];
}

/**
 * @description The rank of a state, for comparisons.
 * @param {string} state - A state.
 * @returns {number} Its position in STATES.
 */
const rank = (state) => STATES.indexOf(state);

/**
 * @description The traffic of a station.
 * @param {object[]|null} disruptions - parseDisruptions(), null when not read.
 * Messages carry no `isActive`: one counts between its start and its end.
 * @param {number} now - Now (ms).
 * @returns {{ state: string, current: object[], upcoming: object[] }} Its
 * state, the disruptions under way (the most serious first) and the ones
 * coming in the next three days (soonest first).
 */
function stationTraffic(disruptions, now) {
  if (!disruptions) {
    return { state: 'unknown', current: [], upcoming: [] };
  }
  const notOver = disruptions.filter((entry) => entry.end === null || entry.end > now);
  const current = notOver
    .filter((entry) => entry.active && (entry.start === null || entry.start <= now))
    .sort((a, b) => rank(b.state) - rank(a.state) || (b.start ?? 0) - (a.start ?? 0));
  const upcoming = notOver
    .filter((entry) => !current.includes(entry))
    .filter(
      (entry) => entry.start !== null && entry.start > now && entry.start - now <= UPCOMING_MS,
    )
    .sort((a, b) => a.start - b.start);
  const state = current.reduce(
    (worst, entry) => (rank(entry.state) > rank(worst) ? entry.state : worst),
    'normal',
  );
  return { state, current, upcoming };
}

/**
 * @description The one-line label of a message.
 * @param {object} disruption - The message.
 * @returns {string} Its title.
 */
const headline = (disruption) => disruption.title || disruption.text;

export {
  KINDS,
  STATES,
  SERIOUS,
  UPCOMING_MS,
  MEDIA,
  plainText,
  titleOf,
  disruptionOf,
  parseDisruptions,
  rank,
  stationTraffic,
  headline,
};
