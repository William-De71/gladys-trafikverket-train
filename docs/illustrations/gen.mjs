// Builds the widget contents of the illustrations with the integration's own
// code: node gen.mjs <repo> <out.json> (run by render.sh)
//
// The two widgets on a Monday morning at Stockholm C: the MADE-UP answers of
// test/fixtures (written after the documented shapes of the Trafikverket
// API: the integration was never run against a real key) go through the real
// parsers (src/departures.js, src/disruptions.js) and the real widget
// builders (src/widgets.js). Added to show what the widgets do with them: a
// cancelled pendeltåg, a signal failure at Stockholm C and works coming
// tomorrow.
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const [repo, out] = process.argv.slice(2);
const load = (path) => import(pathToFileURL(`${repo}/${path}`).href);
const { buildDeparturesWidget, buildDisruptionsWidget } = await load('src/widgets.js');
const { parsePassages } = await load('src/departures.js');
const { parseDisruptions, stationTraffic } = await load('src/disruptions.js');
const { LANGUAGES } = await load('src/i18n.js');
const { departure, disruption } = await load('test/helpers/fixtures.js');
const { stationOf } = await load('src/stations.js');
const fixture = (name) => JSON.parse(readFileSync(`${repo}/test/fixtures/${name}`, 'utf8'));
const manifest = JSON.parse(readFileSync(`${repo}/gladys-assistant-integration.json`, 'utf8'));
const result = (name, type) => fixture(name).RESPONSE.RESULT[0][type];

// Monday 7 December 2026, 09:20:30 in Stockholm.
const NOW = Date.parse('2026-12-07T08:20:30Z');
const TZ = 'Europe/Stockholm';

const known = result('stations.json', 'TrainStation').map(stationOf);
const nameOf = (signature) => known.find((station) => station.code === signature)?.name;
const passages = parsePassages(
  [
    ...result('departures.json', 'TrainAnnouncement'),
    departure({
      at: '09:26',
      cancelled: true,
      product: 'Pendeltåg',
      operator: 'MTRN',
      number: '2626',
      direction: 'Upv',
      via: ['Sod', 'Sol'],
      track: '13',
      deviations: ['Inställt'],
    }),
  ],
  { nameOf },
);
const all = parseDisruptions([
  ...result('messages.json', 'TrainStationMessage'),
  disruption(),
  disruption({
    Id: '7100002',
    MediaType: 'Monitor',
    LocationCode: 'Cst',
    StartDateTime: '2026-12-08T21:00:00.000+01:00',
    EndDateTime: '2026-12-09T05:00:00.000+01:00',
    FreeText:
      'Banarbete mellan Stockholm C och Flemingsberg i natt: inga pendeltåg, ersättningsbussar går från Cityterminalen.',
  }),
]);
const at = (code) => all.filter((entry) => entry.stations.includes(code));
const stations = [
  { name: 'Stockholm C', traffic: stationTraffic(at('Cst'), NOW) },
  { name: 'Malmö C', traffic: stationTraffic(at('M'), NOW) },
];

const contents = {};
for (const language of LANGUAGES) {
  contents[language] = {
    departures: buildDeparturesWidget({
      title: 'Stockholm C',
      passages,
      readAt: NOW,
      count: 7,
      language,
      now: NOW,
      timeZone: TZ,
    }),
    disruptions: buildDisruptionsWidget({
      stations,
      readAt: NOW - 2 * 60 * 1000,
      language,
      now: NOW,
      timeZone: TZ,
    }),
  };
}
const widgets = Object.fromEntries(
  manifest.widgets.map((w) => [w.key, { icon: w.icon, label: w.label }]),
);
writeFileSync(out, JSON.stringify({ now: NOW, widgets, contents }));
