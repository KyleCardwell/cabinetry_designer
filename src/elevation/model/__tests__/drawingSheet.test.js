import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { drawingSheet, sheetSpec, toDrawingPayload } from '../drawingPayload.js';
import { DEFAULT_SETTINGS } from '../constants.js';
import { DEFAULT_DOOR_STYLE, DOOR_DESIGNS } from '../doorStyles.js';
import { effectiveSettings } from '../effectiveSettings.js';
import { newFinishGroup } from '../finishGroups.js';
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

it.each([
  { behaviour: 'sends a plain warning for a flagged door style with tags off', flags: [true],
    expected: 'VERIFY DOOR STYLE' },
  { behaviour: 'sends a plain warning for a flagged drawer front style with tags off', flags: [undefined, true],
    expected: 'VERIFY DOOR STYLE' },
  { behaviour: 'sends style labels in spec row order with tags on', flags: [undefined, true], tags: true,
    expected: 'VERIFY DOOR STYLE', labels: ['A', 'B'] },
  { behaviour: 'sends the displayed project style label in uppercase with tags on', flags: [undefined],
    tags: true, projectStyle: true, labels: ['PROJ A'] },
])('$behaviour (DT4.2.1)', ({ flags, tags = false, projectStyle, expected, labels }) => {
  const doorStyles = flags.map((verify, index) => ({
    ...DEFAULT_DOOR_STYLE,
    id: index === 0 ? 'style-a' : 'style-b',
    label: index === 0 ? 'A' : 'B',
    ...(verify === true ? { verify } : {}),
  }));
  const document = room({
    doorStyleId: 'style-a',
    doorStyleTags: tags,
    ...(flags.length > 1 ? { drawerFrontStyleId: 'style-b' } : {}),
    doorStyles: projectStyle ? [] : doorStyles,
    walls: [wall({ runs: [run({ width: 60, autoCount: false, items: [
      { ...auto('cab'), face: flags.length === 1 ? { type: 'door' } : {
        direction: 'vertical', children: [{ type: 'door', size: null }, { type: 'drawer_front', size: 8 }],
      } },
    ] })] })],
  });
  const settings = effectiveSettings({
    settings: { ...DEFAULT_SETTINGS },
    ...(projectStyle ? { layers: { project: { values: { doorStyles } } } } : {}),
  }, document);
  const design = syncRoom(document, settings);
  const spec = sheetSpec(design, settings);
  if (expected === undefined) expect(spec).not.toHaveProperty('doorVerify');
  else expect(spec.doorVerify).toBe(expected);
  if (labels === undefined) expect(spec).not.toHaveProperty('doorLabels');
  else expect(spec.doorLabels).toEqual(labels);
});

it.each([
  { behaviour: 'sends a shared heading for one style on doors and drawer fronts',
    drawerType: 'drawer_front', expected: ['Door/Drawer Detail:'] },
  { behaviour: 'sends separate headings for door and drawer front styles in spec row order',
    drawerType: 'drawer_front', separateStyles: true, expected: ['Door Detail:', 'Drawer Detail:'] },
  { behaviour: 'counts false fronts as drawers in a shared style heading',
    drawerType: 'false_front', expected: ['Door/Drawer Detail:'] },
  { behaviour: 'counts pair doors as doors in a shared style heading',
    doorType: 'pair_door', drawerType: 'drawer_front', expected: ['Door/Drawer Detail:'] },
  { behaviour: 'sends no headings for a room with no doors', empty: true, expected: [] },
])('$behaviour (DT8)', ({ doorType = 'door', drawerType, separateStyles, empty, expected }) => {
  const document = room({
    doorStyleId: 'style-a',
    ...(separateStyles ? { drawerFrontStyleId: 'style-b' } : {}),
    doorStyles: [
      { ...DEFAULT_DOOR_STYLE, id: 'style-a', label: 'A' },
      { ...DEFAULT_DOOR_STYLE, id: 'style-b', label: 'B' },
    ],
    walls: [wall({ runs: [run({ width: 60, autoCount: false, items: empty ? [] : [
      { ...auto('cab'), face: {
        direction: 'vertical', children: [{ type: doorType, size: null }, { type: drawerType, size: 8 }],
      } },
    ] })] })],
  });
  const settings = effectiveSettings({ settings: { ...DEFAULT_SETTINGS } }, document);
  const spec = sheetSpec(syncRoom(document, settings), settings);
  expect(spec.doorHeadings).toEqual(expected);
  expect(spec.doorDetail).toHaveLength(expected.length);
});

it.each([
  {
    behaviour: 'sends all spec rows for cabinets with doors and drawers',
    face: { direction: 'vertical', children: [
      { type: 'drawer_front', size: 8 }, { type: 'false_front', size: 6 }, { type: 'door', size: null },
    ] },
    interiors: 'PREFINISHED MAPLE PLY', drawers: 'Baltic Birch',
  },
  {
    behaviour: 'omits inapplicable spec rows for a room of only panels',
    face: null, interiors: null, drawers: null,
  },
  {
    behaviour: 'omits the drawer spec for cabinets with doors and no drawer boxes',
    face: { type: 'door' }, interiors: 'PREFINISHED MAPLE PLY', drawers: null,
  },
])(
  '$behaviour (SL4.1)', ({ face, interiors, drawers }) => {
    const { profiles } = JSON.parse(readFileSync(new URL('./fixtures/sectionProfiles.json', import.meta.url), 'utf8'));
    const settings = {
      ...DEFAULT_SETTINGS, layerFinishGroups: [{ level: 'project', node: { finishGroupId: 'W', finishGroups: [
        { ...newFinishGroup([], null, 'W'), materialId: 'mat-walnut', wireBrushed: true },
      ] } }],
      doorDesigns: [...DOOR_DESIGNS, { ...DOOR_DESIGNS[0], id: '110', code: '110' }],
      sectionProfiles: [{ ...profiles.find(({ id }) => id === 'am1'), id: 'ogee', name: 'Ogee', kind: 'door_outside' }],
    };
    const design = syncRoom(room({
      boxMaterial: { materialId: 'mat-prefinished-maple' },
      doorStyleId: 'style-a',
      doorStyles: [
        { ...DEFAULT_DOOR_STYLE, id: 'style-a', label: 'A', designId: '110',
          profiles: { outside: 'ogee', inside: null, panel: null } },
        { ...DEFAULT_DOOR_STYLE, id: 'style-b', label: 'B', designId: 'slab' },
      ],
      walls: [wall({ runs: [run({ width: 60, autoCount: false, items: [
        ...(face ? [{ ...auto('cab'), face }] : []),
        { id: 'panel', kind: 'panel', width: 18, depth: 0.75, styleId: 'style-b' },
      ] })] })],
    }), settings);
    const spec = sheetSpec(design, settings);
    expect(spec).toEqual({
      wood: 'WALNUT - WIRE BRUSHED', finish: '',
      doorDetail: face ? ['A: 110 - OGEE EDGE, SQUARE INSIDE, FLAT PANEL'] : [],
      doorHeadings: face ? [drawers ? 'Door/Drawer Detail:' : 'Door Detail:'] : [],
      doorSketches: face ? spec.doorDetail.map(() => expect.any(Object)) : [],
      details: expect.any(Array),
      interiors, drawers,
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
  ...['letter', 'ledger'].map((paperSize) => ({
    behaviour: `sends the sheet, logo and revisions on ${paperSize}`, round: 'SL7.3',
    paperSize, source: 'cloud', project, versions, date: new Date(2026, 10, 5), logoSvg: '<svg/>',
    expected: { ...title, revisions: ['BR 11/5/26', 'KC 11/24/26'], logoSvg: '<svg/>' },
  })),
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
  expect(payload.paperSize).toBe(paperSize);
  expect(payload.sheet).toEqual(expected);
});
