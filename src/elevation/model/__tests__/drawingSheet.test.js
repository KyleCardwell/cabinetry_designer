import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { drawingSheet, sheetSpec, toDrawingPayload } from '../drawingPayload.js';
import { DEFAULT_SETTINGS } from '../constants.js';
import { DEFAULT_DOOR_STYLE, DOOR_DESIGNS } from '../doorStyles.js';
import { syncRoom } from '../room.js';
import { room, wall, run, auto } from '../../../test/builders.js';

const project = { name: 'Tingey ', address: '2010 E Walker Ln, Holladay, UT 84117' };
const versions = [
  { seq: 2, label: 'KC 11/24/26' },
  { seq: 1, label: 'BR 11/5/26' },
];
const title = {
  jobTitle: 'TINGEY RESIDENCE',
  jobAddress: '2010 E Walker Ln, Holladay, UT 84117',
  date: '11/05/26',
  page: '1',
};

it.each([{ wood: 'Maple', wireBrushed: true, finish: '', boxMaterial: 'Prefinished maple ply' }])(
  'sends effective room materials and resolved door profiles in the sheet spec (SL4)', (report) => {
    const { profiles } = JSON.parse(readFileSync(new URL('./fixtures/sectionProfiles.json', import.meta.url), 'utf8'));
    const settings = {
      ...DEFAULT_SETTINGS, report: { ...DEFAULT_SETTINGS.report, ...report },
      doorDesigns: [...DOOR_DESIGNS, { ...DOOR_DESIGNS[0], id: '110', code: '110' }],
      sectionProfiles: [{ ...profiles.find(({ id }) => id === 'am1'), id: 'ogee', name: 'Ogee', kind: 'door_outside' }],
    };
    const design = syncRoom(room({
      doorStyleId: 'style-a',
      doorStyles: [{ ...DEFAULT_DOOR_STYLE, id: 'style-a', label: 'A', designId: '110',
        profiles: { outside: 'ogee', inside: null, panel: null } }],
      walls: [wall({ runs: [run({ width: 30, items: [{ ...auto('cab'), face: { type: 'door' } }] })] })],
    }), settings);
    const spec = sheetSpec(design, settings);
    expect(spec).toEqual({
      wood: 'Maple - WIRE BRUSHED', finish: '',
      doorDetail: ['A: 110 - OGEE EDGE, SQUARE INSIDE, FLAT PANEL'],
      interiors: 'Prefinished maple ply', drawers: 'Baltic Birch',
    });
    const sheet = drawingSheet(settings, { date: new Date(2026, 10, 30), spec });
    expect(toDrawingPayload(design, settings, { sheet }).sheet.spec).toEqual(spec);
  },
);

it.each([
  {
    behaviour: 'sends project details and issued labels oldest first',
    paperSize: 'archD', source: 'cloud', project, versions, date: new Date(2026, 10, 5),
    expected: { ...title, revisions: ['BR 11/5/26', 'KC 11/24/26'] },
  },
  {
    behaviour: 'limits issued labels to the version being viewed',
    paperSize: 'archD', source: 'version', issuedSeq: 1, project, versions, date: new Date(2026, 10, 5),
    expected: { ...title, revisions: ['BR 11/5/26'] },
  },
  {
    behaviour: 'sends empty project details and revisions for a local room',
    paperSize: 'archD', source: 'local', date: new Date(2026, 7, 19),
    expected: { jobTitle: '', jobAddress: '', date: '08/19/26', page: '1', revisions: [] },
  },
  {
    behaviour: 'omits the sheet key for Ledger exports',
    paperSize: 'ledger', source: 'cloud', project, versions, date: new Date(2026, 10, 5),
    expected: undefined,
  },
  {
    behaviour: 'sends the SVG logo on an Arch D sheet', round: 'SL2',
    paperSize: 'archD', source: 'cloud', project, versions, date: new Date(2026, 10, 5), logoSvg: '<svg/>',
    expected: { ...title, revisions: ['BR 11/5/26', 'KC 11/24/26'], logoSvg: '<svg/>' },
  },
  ...[
    { logoSvg: null, behaviour: 'omits a null logo from an Arch D sheet' },
    { logoSvg: 'x'.repeat(500001), behaviour: 'omits an oversized logo from an Arch D sheet' },
  ].map((values) => ({
    ...values, round: 'SL2',
    paperSize: 'archD', source: 'cloud', project, versions, date: new Date(2026, 10, 5),
    expected: { ...title, revisions: ['BR 11/5/26', 'KC 11/24/26'] },
  })),
].map((values) => ({ round: 'SL1', ...values })))('$behaviour ($round)', ({ paperSize, expected, ...values }) => {
  const settings = { ...DEFAULT_SETTINGS, paperSize };
  const sheet = drawingSheet(settings, values);
  expect(sheet).toEqual(expected);
  const payload = toDrawingPayload(room(), settings, { sheet });
  if (expected === undefined) expect(payload).not.toHaveProperty('sheet');
  else expect(payload.sheet).toEqual(expected);
});
