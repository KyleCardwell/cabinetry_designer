import { expect, it } from 'vitest';
import { CABINET_TYPE_IDS, DEFAULT_SETTINGS } from '../constants.js';
import { DEFAULT_DOOR_STYLE } from '../doorStyles.js';
import { resolveWall, syncRoom } from '../room.js';
import { runSections } from '../runSections.js';
import { crownDetail, furnitureBaseDetail, lightRailDetail, roomDetails, toeKickDetail, woodTopDetail } from '../sheetDetails.js';
import { room, wall, run, auto } from '../../../test/builders.js';
import { profiles } from './fixtures/sectionProfiles.json';

const nz1 = {
  id: 'nz1', name: 'Chamfer nosing', kind: 'nosing',
  geometry: {
    units: 'in', points: { a: [0, 0], b: [0.25, 0], c: [0.5, -0.25], d: [0.5, -1.5], e: [0, -1.5] },
    loops: [{ id: 'L1', closed: true, segs: ['a', 'b', 'c', 'd', 'e'].map((from, i, ids) => ({
      type: 'line', from, to: ids[(i + 1) % ids.length],
    })) }],
  },
  drawnPoints: { elevation: ['c'] },
};

it.each([{
  behaviour: 'draws square and profiled wood tops with face frames and Verify',
  cases: [{}, { picked: true }, { framed: true }, { roomVerify: true }, { runVerify: true }],
}])('$behaviour (DT7)', ({ cases }) => {
  for (const { picked, framed, roomVerify, runVerify } of cases) {
    const settings = { ...DEFAULT_SETTINGS, sectionProfiles: [nz1],
      defaultProfile: { ...DEFAULT_SETTINGS.defaultProfile, ...(picked ? { nosingProfileId: 'nz1' } : {}) } };
    const design = syncRoom(room({
      ...(roomVerify ? { profile: { nosingProfileId: 'nz1', nosingVerify: true } } : {}),
      walls: [wall({ runs: [run({
        cabinetTypeId: CABINET_TYPE_IDS.BASE, width: 60, autoCount: false, top: 'wood',
        ...(framed ? { style: { cabinetStyleId: 14 } } : {}),
        ...(runVerify ? { overrides: { nosingProfileId: 'nz1', nosingVerify: true } } : {}),
        items: [{ ...auto('front'), face: { type: 'door', size: null } }],
      })] })],
    }), settings);
    const view = resolveWall(design, design.walls[0]);
    const expected = {
      kind: 'nosing', title: 'Wood Top Detail', subtitle: 'SQUARE EDGE',
      window: { minX: 18, maxX: 27.125, minY: 31.5, maxY: 38 },
      parts: [
        { fill: 'grey', loop: { closed: true, points: [[0, 34.5], [25.625, 34.5], [25.625, 36], [0, 36]] } },
        { fill: 'none', loop: { closed: true, points: [[0, 4], [24, 4], [24, 34.5], [0, 34.5]] } },
        { fill: 'none', loop: { closed: true, points: [[0, 33.75], [24, 33.75], [24, 34.5], [0, 34.5]] } },
        { fill: 'none', loop: { closed: true, points:
          [[24.0625, 4.125], [24.875, 4.125], [24.875, 34.375], [24.0625, 34.375]] } },
      ],
      lines: [],
      labels: [
        { text: 'WOOD TOP', at: [21.5, 37.5], align: 'right', target: [20.5, 35.625], leader: 'below' },
        { text: 'CABINET TOP', at: [21.5, 32.5], align: 'right', target: [20.5, 34.125], leader: 'above' },
        { text: 'CABINET DOOR', at: [25.375, 32.5], align: 'left', target: [24.46875, 33] },
      ],
      dims: [
        { p1: [25.625, 34.5], p2: [25.625, 36], angle: 90, at: 26.375, text: '1 1/2"' },
        { p1: [24.875, 34.375], p2: [25.625, 34.5], angle: 0, at: 33.625, text: '3/4"' },
      ],
    };
    if (picked || roomVerify || runVerify) {
      expected.subtitle = 'CHAMFER NOSING';
      expected.window.maxX = 26.875;
      expected.parts[0].loop.points = [[0, 34.5], [25.375, 34.5], [25.375, 35.75], [25.125, 36], [0, 36]];
      expected.dims = [
        { p1: [25.375, 34.5], p2: [25.125, 36], angle: 90, at: 26.125, text: '1 1/2"' },
        { p1: [24.875, 34.375], p2: [25.375, 34.5], angle: 0, at: 33.625, text: '1/2"' },
      ];
    }
    if (framed) {
      expected.window = { minX: 18, maxX: 27.0625, minY: 29.75, maxY: 38 };
      expected.parts[0].loop.points = [[0, 34.5], [25.5625, 34.5], [25.5625, 36], [0, 36]];
      expected.parts.splice(3, 1,
        { fill: 'none', loop: { closed: true, points: [[24, 33], [24.8125, 33], [24.8125, 34.5], [24, 34.5]] } },
        { fill: 'none', loop: { closed: true, points:
          [[24, 4], [24.8125, 4], [24.8125, 32.9375], [24, 32.9375]] } });
      expected.labels.splice(2, 1,
        { text: 'FACE FRAME', at: [25.3125, 31.25], align: 'left', target: [24.40625, 33.75] },
        { text: 'CABINET DOOR', at: [25.3125, 30.25], align: 'left', target: [24.40625, 30.75] });
      expected.dims = [
        { p1: [25.5625, 34.5], p2: [25.5625, 36], angle: 90, at: 26.3125, text: '1 1/2"' },
        { p1: [24.8125, 34.5], p2: [25.5625, 34.5], angle: 0, at: 32.25, text: '3/4"' },
      ];
    }
    if (roomVerify || runVerify) expected.verify = true;
    expect(woodTopDetail(design, view, view.runs[0], settings)).toEqual(expected);
  }
});

it.each([{
  behaviour: 'groups wood top setups after light rails and combines Verify flags',
  cases: [
    { second: {}, subtitles: ['SQUARE EDGE'] },
    { second: { overrides: { nosingProfileId: 'nz1' } }, subtitles: ['SQUARE EDGE', 'CHAMFER NOSING'] },
    { second: { cabinetTypeId: CABINET_TYPE_IDS.UPPER, z: 54, height: 36, depth: 12, top: 'crown',
      bottom: [{ id: 'lr', kind: 'light_rail', doors: 'cover', front: 'box' }] },
    subtitles: ['SQUARE EDGE'], kinds: ['toe_kick', 'crown', 'light_rail', 'nosing'] },
    { second: { overrides: { nosingProfileId: null, nosingVerify: true } },
      subtitles: ['SQUARE EDGE'], verify: true },
  ],
}])('$behaviour (DT7)', ({ cases }) => {
  const settings = { ...DEFAULT_SETTINGS, sectionProfiles: [nz1] };
  for (const { second, subtitles, kinds, verify } of cases) {
    const design = syncRoom(room({ walls: [wall({ runs: [{}, second].map((values, index) => run({
      id: `run-${index}`, x: index * 72, cabinetTypeId: CABINET_TYPE_IDS.BASE,
      width: 60, autoCount: false, top: 'wood',
      items: [{ ...auto(`front-${index}`), face: { type: 'door', size: null } }], ...values,
    })) })] }), settings);
    const details = roomDetails(design, settings);
    const woodTops = details.filter(({ kind }) => kind === 'nosing');
    expect(woodTops.map(({ subtitle }) => subtitle)).toEqual(subtitles);
    if (kinds) expect(details.map(({ kind }) => kind)).toEqual(kinds);
    if (verify) expect(woodTops[0].verify).toBe(true);
  }
});

it('omits wood top details for stone tops and uppers with crown (DT7)', () => {
  for (const upper of [false, true]) {
    const settings = { ...DEFAULT_SETTINGS };
    const design = syncRoom(room({ walls: [wall({ runs: [run({
      cabinetTypeId: CABINET_TYPE_IDS.BASE, width: 60, autoCount: false, top: 'stone',
      ...(upper ? { cabinetTypeId: CABINET_TYPE_IDS.UPPER, z: 54, height: 36, depth: 12, top: 'crown' } : {}),
      items: [{ ...auto('front'), face: { type: 'door', size: null } }],
    })] })] }), settings);
    const view = resolveWall(design, design.walls[0]);
    expect(woodTopDetail(design, view, view.runs[0], settings)).toBeNull();
  }
});

it.each([
  { behaviour: 'draws a standard light rail at the box' },
  { behaviour: 'draws a flush light rail at Euro faces', front: 'faces' },
  { behaviour: 'draws a covered light rail behind the bottom frame rail', framed: true },
  { behaviour: 'draws a flush light rail below the face frame', front: 'faces', framed: true },
  { behaviour: 'draws the picked light rail outline and name', picked: true },
  { behaviour: 'flags a light rail picked on the room', picked: true, verify: true },
])('$behaviour (DT5)', ({ front = 'box', framed = false, picked = false, verify = false }) => {
  const points = [[0, 0], [0, -2], [-0.75, -2], [-0.75, -0.5], [-2, -0.5], [-2, 0]];
  const lr1 = { id: 'lr1', kind: 'light_rail', name: 'Cove Rail', geometry: {
    units: 'in', points: Object.fromEntries(points.map((point, index) => [String(index), point])),
    loops: [{ id: 'loop', closed: true, segs: points.map((_, index) => ({
      type: 'line', from: String(index), to: String((index + 1) % points.length),
    })) }],
  } };
  const settings = { ...DEFAULT_SETTINGS, sectionProfiles: [lr1], defaultProfile: {
    ...DEFAULT_SETTINGS.defaultProfile, ...(picked && !verify ? { lightRailProfileId: 'lr1' } : {}),
  } };
  const design = syncRoom(room({
    ...(verify ? { profile: { lightRailProfileId: 'lr1', lightRailVerify: true } } : {}),
    walls: [wall({ runs: [run({
      cabinetTypeId: CABINET_TYPE_IDS.UPPER, z: 54, height: 36, depth: 12, width: 60, autoCount: false,
      ...(framed ? { style: { cabinetStyleId: 14 } } : {}),
      items: [{ ...auto('front'), face: { type: 'door', size: null } }],
      bottom: [{ id: 'lr', kind: 'light_rail', doors: 'cover', front }],
    })] })],
  }), settings);
  const view = resolveWall(design, design.walls[0]);
  const expected = {
    kind: 'light_rail', title: 'Light Rail Detail', subtitle: '1 1/2" LIGHT RAIL',
    window: { minX: 6, maxX: 14.375, minY: 51, maxY: 59 },
    parts: [
      { fill: 'grey', loop: { closed: true, points:
        [[11.25, 52.5], [12, 52.5], [12, 54], [8.75, 54], [8.75, 53.25], [11.25, 53.25]] } },
      { fill: 'none', loop: { closed: true, points: [[0, 54], [12, 54], [12, 90], [0, 90]] } },
      { fill: 'none', loop: { closed: true, points: [[0, 54], [12, 54], [12, 54.75], [0, 54.75]] } },
      { fill: 'none', loop: { closed: true, points:
        [[12.0625, 52.375], [12.875, 52.375], [12.875, 89.875], [12.0625, 89.875]] } },
    ],
    lines: [],
    labels: [
      { text: 'LIGHT RAIL', at: [8.25, 52], align: 'right', target: [10.375, 53.625] },
      { text: 'CABINET BOTTOM', at: [9.5, 56.5], align: 'right', target: [8.5, 54.375], leader: 'below' },
      { text: 'CABINET DOOR', at: [13.375, 57], align: 'left', target: [12.46875, 56.5] },
    ],
    dims: [{ p1: [12, 52.5], p2: [12, 54], angle: 90, at: 13.625, text: '1 1/2"' }],
  };
  if (front === 'faces') {
    expected.title = 'Flush Light Rail Detail';
    expected.parts[0].loop.points =
      [[12.125, 52.5], [12.875, 52.5], [12.875, 54], [9.625, 54], [9.625, 53.25], [12.125, 53.25]];
    expected.parts[3].loop.points =
      [[12.0625, 54.125], [12.875, 54.125], [12.875, 89.875], [12.0625, 89.875]];
    expected.labels[0] = { text: 'LIGHT RAIL', at: [9.125, 52], align: 'right', target: [11.25, 53.625] };
    expected.dims[0] = { p1: [12.875, 52.5], p2: [12.875, 54], angle: 90, at: 13.625, text: '1 1/2"' };
  }
  if (framed) {
    expected.window = { minX: 6, maxX: 14.3125, minY: 51, maxY: 59.25 };
    expected.parts.splice(3, 1,
      { fill: 'none', loop: { closed: true, points:
        [[12, 52.5], [12.8125, 52.5], [12.8125, 54.75], [12, 54.75]] } },
      { fill: 'none', loop: { closed: true, points:
        [[12, 54.8125], [12.8125, 54.8125], [12.8125, 90], [12, 90]] } });
    expected.labels.splice(2, 1,
      { text: 'FACE FRAME', at: [13.3125, 55.75], align: 'left', target: [12.40625, 53.625] },
      { text: 'CABINET DOOR', at: [13.3125, 57.25], align: 'left', target: [12.40625, 56.75] });
    expected.dims[0].at = 13.5625;
    if (front === 'faces') {
      expected.window.minY = 50.25;
      expected.parts[0].loop.points =
        [[12.0625, 51.75], [12.8125, 51.75], [12.8125, 53.25],
          [9.5625, 53.25], [9.5625, 52.5], [12.0625, 52.5]];
      expected.parts[3].loop.points =
        [[12, 53.25], [12.8125, 53.25], [12.8125, 54.75], [12, 54.75]];
      expected.labels[0] = { text: 'LIGHT RAIL', at: [9.0625, 51.25],
        align: 'right', target: [11.1875, 52.875] };
      expected.labels[2].target = [12.40625, 54];
      expected.dims[0] = { p1: [12.8125, 51.75], p2: [12.8125, 53.25],
        angle: 90, at: 13.5625, text: '1 1/2"' };
    }
  }
  if (picked) {
    expected.subtitle = 'COVE RAIL';
    expected.window.minY = 50.5;
    expected.parts[0].loop.points = [[12, 54], [12, 52], [11.25, 52], [11.25, 53.5], [10, 53.5], [10, 54]];
    expected.parts[3].loop.points =
      [[12.0625, 51.875], [12.875, 51.875], [12.875, 89.875], [12.0625, 89.875]];
    expected.labels[0] = { text: 'LIGHT RAIL', at: [9.5, 51.5], align: 'right', target: [11, 53.625] };
    expected.dims[0] = { p1: [12, 52], p2: [12, 54], angle: 90, at: 13.625, text: '2"' };
  }
  if (verify) expected.verify = true;
  expect(lightRailDetail(design, view, view.runs[0], settings)).toEqual(expected);
});

it.each([
  { behaviour: 'groups matching light rails into one room detail' },
  { behaviour: 'orders box and flush light rail details by their first run', front: 'faces' },
  { behaviour: 'places light rail details after toe kick and crown details', base: true },
  { behaviour: 'flags a light rail group when another run has Verify', verify: true },
])('$behaviour (DT5)', ({ front = 'box', base = false, verify = false }) => {
  const settings = { ...DEFAULT_SETTINGS };
  const design = syncRoom(room({ walls: [wall({ runs: [0, 1].map((index) => run({
    id: `run-${index}`, x: index * 72, width: 60, autoCount: false,
    ...(base && index === 0 ? {} : {
      cabinetTypeId: CABINET_TYPE_IDS.UPPER, z: 54, height: 36, depth: 12,
      bottom: [{ id: `lr-${index}`, kind: 'light_rail', doors: 'cover',
        front: index ? front : 'box', ...(index && verify ? { verify: true, profileId: null } : {}) }],
    }),
    items: [{ ...auto(`front-${index}`), face: { type: 'door', size: null } }],
  })) })] }), settings);
  const details = roomDetails(design, settings);
  const rails = details.filter(({ kind }) => kind === 'light_rail');
  expect(rails.map(({ title }) => title)).toEqual(front === 'faces'
    ? ['Light Rail Detail', 'Flush Light Rail Detail'] : ['Light Rail Detail']);
  if (base) expect(details.map(({ kind }) => kind)).toEqual(['toe_kick', 'crown', 'light_rail']);
  if (verify) expect(rails[0].verify).toBe(true);
});

it('omits a light rail detail without a light rail section (DT5)', () => {
  const settings = { ...DEFAULT_SETTINGS };
  for (const bottom of [undefined, [{ id: 'trough', kind: 'light_trough', height: 2, doors: 'cover' }]]) {
    const design = syncRoom(room({ walls: [wall({ runs: [run({
      cabinetTypeId: CABINET_TYPE_IDS.UPPER, z: 54, height: 36, depth: 12, width: 60, autoCount: false,
      items: [{ ...auto('front'), face: { type: 'door', size: null } }],
      ...(bottom ? { bottom } : {}),
    })] })] }), settings);
    const view = resolveWall(design, design.walls[0]);
    expect(lightRailDetail(design, view, view.runs[0], settings)).toBeNull();
  }
});

it.each([
  { behaviour: 'flags a crown detail for its crown pick', flag: 'crownVerify', verify: true },
  { behaviour: 'flags a crown detail for its top mold pick', flag: 'topMoldVerify', verify: true },
  { behaviour: 'omits verification for top mold None', flag: 'topMoldVerify', topMold: 'none', verify: false },
  { behaviour: 'omits verification for unflagged picks', verify: false },
  { behaviour: 'flags a furniture base detail for its run pick', furniture: true, verify: true },
])('$behaviour (DT4.1)', ({ flag, topMold = 'tm3', furniture = false, verify }) => {
  const settings = { ...DEFAULT_SETTINGS, sectionProfiles: profiles,
    defaultProfile: { ...DEFAULT_SETTINGS.defaultProfile,
      crownProfileId: 'cr45', topMoldProfileId: topMold } };
  const design = syncRoom(room({
    profile: flag ? { crownProfileId: 'cr45', topMoldProfileId: topMold, [flag]: true } : {},
    walls: [wall({ runs: [run({
      ...(!furniture ? { cabinetTypeId: CABINET_TYPE_IDS.UPPER, z: 54, height: 36, depth: 12 } : {}),
      width: 60, autoCount: false,
      overrides: furniture ? { baseKind: 'furniture_base', furnitureBaseProfileId: 'fb4',
        furnitureBaseProud: 0.8125, furnitureBaseVerify: true } : {},
      items: [{ ...auto('front'), face: { type: 'door', size: null } }],
    })] })],
  }), settings);
  const view = resolveWall(design, design.walls[0]);
  const subject = view.runs[0];
  const drawing = furniture ? furnitureBaseDetail : crownDetail;
  const detail = drawing(design, view, subject, settings);
  if (verify) expect(detail.verify).toBe(true);
  else expect(detail).not.toHaveProperty('verify');
  const unflagged = drawing({ ...design, profile: {} }, view,
    { ...subject, overrides: { ...subject.overrides, furnitureBaseVerify: undefined } }, settings);
  expect(detail).toEqual({ ...unflagged, ...(verify ? { verify: true } : {}) });
});

it('flags a grouped crown when another wall has a flagged pick (DT4.1)', () => {
  const settings = { ...DEFAULT_SETTINGS, sectionProfiles: profiles,
    defaultProfile: { ...DEFAULT_SETTINGS.defaultProfile, crownProfileId: 'cr45', topMoldProfileId: 'tm3' } };
  const design = syncRoom(room({ walls: [0, 1].map((index) => wall({
    id: `wall-${index}`, y: index * 120,
    profile: index ? { crownProfileId: 'cr45', crownVerify: true } : {},
    runs: [run({ id: `upper-${index}`, cabinetTypeId: CABINET_TYPE_IDS.UPPER,
      z: 54, height: 36, depth: 12, width: 60, autoCount: false,
      items: [{ ...auto(`front-${index}`), face: { type: 'door', size: null } }],
    })],
  })) }), settings);
  const view = resolveWall(design, design.walls[0]);
  expect(roomDetails(design, settings)).toEqual([
    { ...crownDetail(design, view, view.runs[0], settings), verify: true },
  ]);
});

it.each([
  { behaviour: 'draws the picked crown and overlapping top mold', picked: true },
  { behaviour: 'marks unpicked crown and top mold with placeholders', picked: false },
  { behaviour: 'draws a flush cabinet top and hanging top rail', picked: true, framed: true },
  { behaviour: 'omits the ceiling above a crown that does not reach it', picked: true, wallHeight: 100 },
])('$behaviour (DT3)', ({ picked, framed = false, wallHeight = 96 }) => {
  const settings = { ...DEFAULT_SETTINGS, sectionProfiles: profiles,
    defaultProfile: { ...DEFAULT_SETTINGS.defaultProfile, wallHeight,
      ...(picked ? { crownProfileId: 'cr45', topMoldProfileId: 'tm3' } : {}) } };
  const design = syncRoom(room({ walls: [wall({ runs: [run({
    cabinetTypeId: CABINET_TYPE_IDS.UPPER, z: 54, height: 36, depth: 12, width: 60, autoCount: false,
    ...(framed ? { style: { cabinetStyleId: 14 } } : {}),
    items: [{ ...auto('front'), face: { type: 'door', size: null } }],
  })] })] }), settings);
  const view = resolveWall(design, design.walls[0]);
  const detail = crownDetail(design, view, view.runs[0], settings);
  const expected = {
    kind: 'crown', title: 'Crown Detail', subtitle: 'CROWN 4 1/2',
    window: { minX: 6, maxX: 19.125, minY: 87, maxY: 96.5 },
    parts: [
      { fill: 'grey', loop: { closed: true, points:
        [[13.125, 96], [16.125, 96], [16.125, 95], [13.625, 92], [13.625, 91.5], [13.125, 91.5]] } },
      { fill: 'grey', loop: { closed: true, points:
        [[13.125, 90], [13.125, 90.75], [13, 90.75], [13, 93], [11.625, 93], [11.625, 90]] } },
      { fill: 'none', loop: { closed: true, points: [[0, 54], [12, 54], [12, 90], [0, 90]] } },
      { fill: 'none', loop: { closed: true, points: [[0, 89.25], [12, 89.25], [12, 90], [0, 90]] } },
      { fill: 'none', loop: { closed: true, points:
        [[12.0625, 53.875], [12.875, 53.875], [12.875, 89.875], [12.0625, 89.875]] } },
    ],
    lines: [{ start: [6, 96], end: [19.125, 96] }],
    labels: [
      { text: 'CABINET TOP', at: [9.5, 88], align: 'right', target: [8.5, 89.625], leader: 'above' },
      { text: 'CABINET DOOR', at: [13.375, 88], align: 'left', target: [12.46875, 88.5] },
      { text: 'CEILING', at: [11, 95], align: 'right', target: [11.5, 96] },
    ],
    dims: [
      { p1: [13.125, 90], p2: [13.625, 91.5], angle: 90, at: 16.875, text: '1 1/2"' },
      { p1: [13.625, 91.5], p2: [16.125, 96], angle: 90, at: 16.875, text: '4 1/2"' },
      { p1: [13.125, 90], p2: [16.125, 96], angle: 90, at: 18.375, text: '6"' },
      { p1: [12.875, 89.875], p2: [16.125, 95], angle: 0, at: 89.125, text: '3 1/4"' },
    ],
  };
  if (!picked) {
    expected.subtitle = 'TBD';
    expected.unknownAt = [14.75, 93.75];
    expected.window.maxX = 18.875;
    expected.parts[0] = { fill: 'none', loop: { closed: true, points:
      [[13.625, 91.5], [15.875, 91.5], [15.875, 96], [13.625, 96]] } };
    expected.parts[1] = { fill: 'none', loop: { closed: true, points:
      [[12.875, 90], [13.625, 90], [13.625, 91.5], [12.875, 91.5]] } };
    expected.lines[0].end = [18.875, 96];
    expected.dims = [
      { p1: [13.625, 90], p2: [13.625, 91.5], angle: 90, at: 16.625, text: '1 1/2"' },
      { p1: [15.875, 91.5], p2: [15.875, 96], angle: 90, at: 16.625, text: '4 1/2"' },
      { p1: [13.625, 90], p2: [15.875, 96], angle: 90, at: 18.125, text: '6"' },
      { p1: [12.875, 89.875], p2: [15.875, 91.5], angle: 0, at: 89.125, text: '3"' },
    ];
  }
  if (framed) {
    expected.window = { minX: 6, maxX: 19.0625, minY: 85.25, maxY: 96.5 };
    expected.parts[0].loop.points =
      [[13.0625, 96], [16.0625, 96], [16.0625, 95], [13.5625, 92], [13.5625, 91.5], [13.0625, 91.5]];
    expected.parts[1].loop.points =
      [[13.0625, 90], [13.0625, 90.75], [12.9375, 90.75], [12.9375, 93], [11.5625, 93], [11.5625, 90]];
    expected.parts.splice(4, 1,
      { fill: 'none', loop: { closed: true, points: [[12, 88.5], [12.8125, 88.5], [12.8125, 90], [12, 90]] } },
      { fill: 'none', loop: { closed: true, points:
        [[12, 53.25], [12.8125, 53.25], [12.8125, 88.4375], [12, 88.4375]] } });
    expected.lines[0].end = [19.0625, 96];
    expected.labels.splice(1, 1,
      { text: 'FACE FRAME', at: [13.3125, 86.75], align: 'left', target: [12.40625, 89.25] },
      { text: 'CABINET DOOR', at: [13.3125, 85.75], align: 'left', target: [12.40625, 86.25] });
    expected.dims = [
      { p1: [12.8125, 88.5], p2: [12.8125, 90], angle: 90, at: 16.8125, text: '1 1/2"' },
      { p1: [13.0625, 90], p2: [13.5625, 91.5], angle: 90, at: 16.8125, text: '1 1/2"' },
      { p1: [13.5625, 91.5], p2: [16.0625, 96], angle: 90, at: 16.8125, text: '4 1/2"' },
      { p1: [13.0625, 90], p2: [16.0625, 96], angle: 90, at: 18.3125, text: '6"' },
      { p1: [12.8125, 90], p2: [16.0625, 95], angle: 0, at: 87.75, text: '3 1/4"' },
    ];
  }
  if (wallHeight === 100) {
    expected.lines = [];
    expected.labels.pop();
  }
  expect(detail).toEqual(expected);
});

it('omits crown details for crown None and stone tops (DT3)', () => {
  for (const upper of [true, false]) {
    const settings = { ...DEFAULT_SETTINGS, sectionProfiles: profiles,
      defaultProfile: { ...DEFAULT_SETTINGS.defaultProfile,
        crownProfileId: upper ? 'none' : 'cr45', topMoldProfileId: 'tm3' } };
    const design = syncRoom(room({ walls: [wall({ runs: [run({
      ...(upper ? { cabinetTypeId: CABINET_TYPE_IDS.UPPER, z: 54, height: 36, depth: 12 } : {}),
      width: 60, autoCount: false,
      items: [{ ...auto('front'), face: { type: 'door', size: null } }],
    })] })] }), settings);
    const view = resolveWall(design, design.walls[0]);
    expect(crownDetail(design, view, view.runs[0], settings)).toBeNull();
  }
});

it.each([
  { behaviour: 'groups matching crowns and draws the run at the ceiling',
    runs: [{ z: 50, top: 'crown' }, { x: 72 }], kinds: ['crown'], stacks: ['6"'], tops: [96.5] },
  { behaviour: 'orders toe kick details before crown details',
    runs: [{ base: true }, { x: 72 }], kinds: ['toe_kick', 'crown'], stacks: ['6"'], tops: [96.5] },
  { behaviour: 'separates crowns with different stacks across walls',
    runs: [{ x: 72 }], secondStack: 7, kinds: ['crown', 'crown'], stacks: ['6"', '7"'], tops: [96.5, 97.5] },
])('$behaviour (DT3)', ({ runs, secondStack, kinds, stacks, tops }) => {
  const settings = { ...DEFAULT_SETTINGS, sectionProfiles: profiles,
    defaultProfile: { ...DEFAULT_SETTINGS.defaultProfile, crownProfileId: 'cr45', topMoldProfileId: 'tm3' } };
  const design = syncRoom(room({ walls: [wall({ runs: runs.map(({ base, ...values }, index) => run({
    id: `run-${index}`, width: 60, autoCount: false,
    ...(!base ? { cabinetTypeId: CABINET_TYPE_IDS.UPPER, z: 54, height: 36, depth: 12 } : {}),
    items: [{ ...auto(`front-${index}`), face: { type: 'door', size: null } }], ...values,
  })) }), ...(secondStack ? [wall({ id: 'second', y: 120, profile: { crownStackHeight: secondStack },
    runs: [run({ id: 'second-upper', cabinetTypeId: CABINET_TYPE_IDS.UPPER,
      z: 54, height: 36, depth: 12, width: 60, autoCount: false, top: 'crown',
      items: [{ ...auto('second-front'), face: { type: 'door', size: null } }],
    })] })] : [])] }), settings);
  const details = roomDetails(design, settings);
  expect(details.map(({ kind }) => kind)).toEqual(kinds);
  const crowns = details.filter(({ kind }) => kind === 'crown');
  expect(crowns.map(({ dims }) => dims[2].text)).toEqual(stacks);
  expect(crowns.map(({ window }) => window.maxY)).toEqual(tops);
  expect(crowns[0].window.minY).toBe(87);
  expect(crowns[0].lines).toEqual([{ start: [6, 96], end: [19.125, 96] }]);
  if (secondStack) expect(crowns[1].lines).toEqual([]);
  const view = resolveWall(design, design.walls[0]);
  expect(toeKickDetail(design, view, view.runs.find(({ cabinetTypeId }) => cabinetTypeId === CABINET_TYPE_IDS.UPPER), settings)).toBeNull();
});

it.each([
  { behaviour: 'draws the picked furniture base profile', profileId: 'fb4' },
  { behaviour: 'marks an unpicked furniture base TBD', profileId: null },
  { behaviour: 'gives a flush TBD furniture base room for its marker', profileId: null, proud: 0 },
  { behaviour: 'draws the deck, rail and inset door above a furniture base', profileId: 'fb4', framed: true },
])('$behaviour (DT2)', ({ profileId, proud = 0.8125, framed = false }) => {
  const settings = { ...DEFAULT_SETTINGS, sectionProfiles: profiles };
  const design = syncRoom(room({ walls: [wall({ runs: [run({
    width: 60, autoCount: false, ...(framed ? { style: { cabinetStyleId: 14 } } : {}),
    overrides: { baseKind: 'furniture_base', furnitureBaseProfileId: profileId, furnitureBaseProud: proud },
    items: [{ ...auto('front'), face: { type: 'door', size: null } }],
  })] })] }), settings);
  const details = roomDetails(design, settings);
  expect(details).toHaveLength(1);
  const detail = details[0];
  const view = resolveWall(design, design.walls[0]);
  const subject = view.runs[0];
  expect(toeKickDetail(design, view, subject, settings)).toBeNull();
  expect(furnitureBaseDetail(design, view, subject, settings)).toEqual(detail);
  const sections = runSections(design, view, subject, settings);
  const box = sections.find(({ piece }) => piece === 'box');
  const faces = sections.find(({ piece }) => piece === 'faces');
  const Bk = framed ? faces.front : 24.875;
  const Bf = framed ? Bk + 0.8125 : proud === 0 ? 25.625 : 25.6875;
  const mid = framed ? (Bk + Bf) / 2 : proud === 0 ? 25.25 : 25.28125;
  const z = framed ? box.z : 4;
  expect(detail).toEqual({
    kind: 'furniture_base', title: 'Furniture Base Detail',
    subtitle: profileId ? 'FURNITURE BASE 4' : 'TBD',
    window: { minX: 18, maxX: Bf + 1.5, minY: 0, maxY: framed ? z + 6 : 9 },
    parts: [
      { fill: profileId ? 'grey' : 'none', loop: { closed: true, points: profileId
        ? [[Bk, 4], [Bk + 0.5, 4], [Bf, 3.6875], [Bf, 0], [Bk, 0]]
        : [[Bk, 0], [Bf, 0], [Bf, 4], [Bk, 4]] } },
      { fill: 'none', loop: { closed: true, points: [
        [box.back, z], [24, z], [24, z + box.height], [box.back, z + box.height],
      ] } },
      { fill: 'none', loop: { closed: true, points: framed
        ? [[box.back, z + 0.75], [24, z + 0.75], [24, z + 1.5], [box.back, z + 1.5]]
        : [[0, 4], [24, 4], [24, 4.75], [0, 4.75]] } },
      ...(framed ? [{ fill: 'none', loop: { closed: true, points: [
        [faces.back, faces.z], [Bk, faces.z], [Bk, z + 1.5], [faces.back, z + 1.5],
      ] } }] : []),
      { fill: 'none', loop: { closed: true, points: [
        [faces.back, framed ? z + 1.5625 : faces.z], [Bk, framed ? z + 1.5625 : faces.z],
        [Bk, faces.z + faces.height], [faces.back, faces.z + faces.height],
      ] } },
    ],
    lines: [
      { start: [18, 0], end: [Bf + 1.5, 0] },
      { start: [Bk, 4], end: [24, 4] },
    ],
    labels: [
      { text: 'FURNITURE BASE', at: [23, framed ? 1 : 2], align: 'right',
        target: [mid, framed ? 1 : 3] },
      ...(framed ? [{ text: 'FACE FRAME', at: [23, 3], align: 'right',
        target: [(faces.back + Bk) / 2, z + 0.75] }] : []),
      { text: 'CABINET BOTTOM', at: [21.5, framed ? z + 3.5 : 6.5], align: 'right',
        target: [20.5, framed ? z + 1.125 : 4.375], leader: 'below' },
      { text: 'CABINET DOOR', at: [Bf + 0.5, framed ? z + 4 : 7], align: 'left',
        target: [(faces.back + Bk) / 2, framed ? z + 3.5 : 6.5] },
    ],
    dims: [
      { p1: [Bf, 0], p2: [Bf, 4], angle: 90, at: Bf + 0.75, text: '4"' },
      ...(framed ? [{ p1: [Bk, z], p2: [Bk, z + 1.5], angle: 90,
        at: Bf + 0.75, text: '1 1/2"' }] : []),
    ],
    ...(!profileId ? { unknownAt: [mid, 2] } : {}),
  });
  expect(detail.parts).toHaveLength(framed ? 5 : 4);
});

it('orders toe kicks before furniture bases and groups furniture bases by height (DT2)', () => {
  const settings = { ...DEFAULT_SETTINGS, sectionProfiles: profiles };
  for (const { overrides, kinds, subtitles } of [
    { overrides: [{ baseKind: 'furniture_base' }, {}],
      kinds: ['toe_kick', 'furniture_base'], subtitles: ['4" TOE KICK - 3" SETBACK', 'TBD'] },
    { overrides: [
      { baseKind: 'furniture_base', furnitureBaseProfileId: 'fb4' },
      { baseKind: 'furniture_base', furnitureBaseProfileId: 'fb4', toeKickHeight: 6 },
    ], kinds: ['furniture_base', 'furniture_base'], subtitles: ['FURNITURE BASE 4', 'FURNITURE BASE 4'] },
  ]) {
    const design = syncRoom(room({ walls: [wall({ runs: overrides.map((values, index) => run({
      id: `run-${index}`, x: index * 72, width: 60, autoCount: false, overrides: values,
      items: [{ ...auto(`cab-${index}`), face: { type: 'door', size: null } }],
    })) })] }), settings);
    const details = roomDetails(design, settings);
    expect(details.map(({ kind }) => kind)).toEqual(kinds);
    expect(details.map(({ subtitle }) => subtitle)).toEqual(subtitles);
    if (kinds[0] === 'furniture_base') {
      expect(details.map(({ dims }) => dims[0].text)).toEqual(['4"', '6"']);
    }
  }
});

it.each([
  { behaviour: 'sends the default toe kick section', runs: [{}], subtitles: ['4" TOE KICK - 3" SETBACK'] },
  { behaviour: 'draws default pair doors in the toe kick detail', round: 'DT2.2',
    runs: [{ items: [auto('pair')] }], subtitles: ['4" TOE KICK - 3" SETBACK'] },
  { behaviour: 'deduplicates matching base runs', runs: [{}, {}], subtitles: ['4" TOE KICK - 3" SETBACK'] },
  { behaviour: 'sends separate toe kick heights', runs: [{}, { overrides: { toeKickHeight: 5 } }],
    subtitles: ['4" TOE KICK - 3" SETBACK', '5" TOE KICK - 3" SETBACK'] },
].map((row) => ({ round: 'DT1', ...row })))('$behaviour ($round)', ({ runs, subtitles }) => {
  const settings = { ...DEFAULT_SETTINGS };
  const design = syncRoom(room({ walls: [wall({ runs: runs.map((values, index) => run({
    id: `run-${index}`, x: index * 72, width: 60, autoCount: false,
    items: [{ ...auto(`cab-${index}`), face: { type: 'door', size: null } }], ...values,
  })) })] }), settings);
  const details = roomDetails(design, settings);
  expect(details.map(({ subtitle }) => subtitle)).toEqual(subtitles);
  const view = resolveWall(design, design.walls[0]);
  expect(toeKickDetail(design, view, view.runs[0], settings)).toEqual(details[0] ?? null);
  if (!details.length) return;

  const detail = details[0];
  expect(detail).toMatchObject({
    kind: 'toe_kick', title: 'Toe Kick Detail',
    window: { minX: 18, maxX: 26.375, minY: 0, maxY: 9 },
    parts: [
      { fill: 'grey', loop: { closed: true, points: [[21.125, 0], [21.875, 0], [21.875, 4], [21.125, 4]] } },
      { fill: 'none', loop: { closed: true, points: [[0, 4], [24, 4], [24, 34.5], [0, 34.5]] } },
      { fill: 'none', loop: { closed: true, points: [[0, 4], [24, 4], [24, 4.75], [0, 4.75]] } },
      { fill: 'none', loop: { closed: true, points: expect.any(Array) } },
    ],
    lines: [{ start: [18, 0], end: [26.375, 0] }],
    labels: [
      { text: 'TOE KICK', at: [20.125, 2], align: 'right', target: [21.5, 2.5] },
      { text: 'CABINET BOTTOM', at: [21.5, 6.5], align: 'right', target: [20.5, 4.375], leader: 'below' },
      { text: 'CABINET DOOR', at: [25.375, 7], align: 'left', target: [24.46875, 6.5] },
    ],
    dims: [
      { p1: [21.875, 4], p2: [24.875, 4], angle: 0, at: 3.25, text: '3"' },
      { p1: [24, 0], p2: [24, 4], angle: 90, at: 25.625, text: '4"' },
    ],
  });
  const sections = runSections(design, view, view.runs[0], settings);
  const box = sections.find(({ piece }) => piece === 'box');
  const faces = sections.find(({ piece }) => piece === 'faces');
  expect(detail.window.maxX - detail.window.minX).toBe(6 + (faces.front - box.front) + 1.5);
  expect(detail.window.maxY - detail.window.minY).toBe(box.z + 5);
  expect(detail.parts[3].loop.points).toEqual([
    [faces.back, faces.z], [faces.front, faces.z],
    [faces.front, faces.z + faces.height], [faces.back, faces.z + faces.height],
  ]);
});

it('draws the deck up, bottom rail and inset door in a face frame toe kick detail (DT1.3)', () => {
  const settings = { ...DEFAULT_SETTINGS };
  const design = syncRoom(room({ walls: [wall({ runs: [run({
    width: 60, autoCount: false, style: { cabinetStyleId: 14 },
    items: [{ ...auto('front'), face: { type: 'door', size: null } }],
  })] })] }), settings);
  const details = roomDetails(design, settings);
  expect(details).toHaveLength(1);
  const view = resolveWall(design, design.walls[0]);
  const sections = runSections(design, view, view.runs[0], settings);
  const box = sections.find(({ piece }) => piece === 'box');
  const faces = sections.find(({ piece }) => piece === 'faces');
  const z = box.z;
  const F = faces.front;
  const t = F - 3;
  const mid = (faces.back + F) / 2;
  const detail = details[0];
  expect(toeKickDetail(design, view, view.runs[0], settings)).toEqual(detail);
  expect(detail).toMatchObject({
    kind: 'toe_kick', title: 'Toe Kick Detail', subtitle: '4" TOE KICK - 3" SETBACK',
    window: { minX: 18, maxX: F + 1.5, minY: 0, maxY: z + 6 },
    parts: [
      { fill: 'grey', loop: { closed: true, points: [[t - 0.75, 0], [t, 0], [t, 4], [t - 0.75, 4]] } },
      { fill: 'none', loop: { closed: true, points: [
        [box.back, z], [24, z], [24, z + box.height], [box.back, z + box.height],
      ] } },
      { fill: 'none', loop: { closed: true, points: [
        [box.back, z + 0.75], [24, z + 0.75], [24, z + 1.5], [box.back, z + 1.5],
      ] } },
      { fill: 'none', loop: { closed: true, points: [
        [faces.back, faces.z], [F, faces.z], [F, z + 1.5], [faces.back, z + 1.5],
      ] } },
      { fill: 'none', loop: { closed: true, points: [
        [faces.back, z + 1.5625], [F, z + 1.5625],
        [F, faces.z + faces.height], [faces.back, faces.z + faces.height],
      ] } },
    ],
    labels: [
      { text: 'TOE KICK', at: [t - 1.75, 2], align: 'right', target: [t - 0.375, 2.5] },
      { text: 'CABINET BOTTOM', at: [21.5, z + 3.5], align: 'right',
        target: [20.5, z + 1.125], leader: 'below' },
      { text: 'FACE FRAME', at: [F + 0.375, 1], align: 'right',
        target: [mid, z + 0.375], leader: 'above' },
      { text: 'CABINET DOOR', at: [F + 0.5, z + 4], align: 'left', target: [mid, z + 3.5] },
    ],
    dims: [
      { p1: [t, 4], p2: [F, 4], angle: 0, at: 3.25, text: '3"' },
      { p1: [24, 0], p2: [24, 4], angle: 90, at: F + 0.75, text: '4"' },
      { p1: [24, z], p2: [24, z + 1.5], angle: 90, at: F + 0.75, text: '1 1/2"' },
    ],
  });
});

it('distinguishes frames and ignores face offsets in wall and side order (DT1.1)', () => {
  const settings = { ...DEFAULT_SETTINGS, insetFrame: { ...DEFAULT_SETTINGS.insetFrame, thickness: 0.875 } };
  const design = syncRoom(room({
    doorStyles: [{ ...DEFAULT_DOOR_STYLE, id: 'thick', thickness: 1 }],
    walls: [
      wall({ id: 'first', runs: [
        run({ id: 'frame', wallSide: 'back', width: 36, style: { cabinetStyleId: 14 },
          items: [{ ...auto('a'), face: { type: 'door', size: null } }] }),
        run({ id: 'euro', width: 36, items: [{ ...auto('b'), face: { type: 'door', size: null } }] }),
      ] }),
      wall({ id: 'second', y: 120, runs: [
        run({ id: 'thick', width: 36, doorStyleId: 'thick',
          items: [{ ...auto('c'), face: { type: 'door', size: null } }] }),
        run({ id: 'duplicate', x: 72, width: 36,
          items: [{ ...auto('d'), face: { type: 'door', size: null } }] }),
      ] }),
    ],
  }), settings);
  const details = roomDetails(design, settings);
  expect(details).toEqual(['front', 'back'].map((side) => {
    const view = resolveWall(design, design.walls[0], side);
    return toeKickDetail(design, view, view.runs[0], settings);
  }));
  expect(details.map(({ labels }) => labels[2].text)).toEqual(['CABINET DOOR', 'FACE FRAME']);
  expect(details.map(({ window }) => window.maxX)).toEqual([26.375, 26.375]);
});

it('uses the first run with fronts for matching toe kicks in either walk order (DT1.1)', () => {
  const settings = { ...DEFAULT_SETTINGS };
  for (const type of ['door', 'drawer_front', 'false_front']) {
    for (const tFillerFirst of [false, true]) {
      const base = run({ id: 'base', width: 60, autoCount: false,
        items: [{ ...auto('front'), face: { type, size: null } }] });
      const tFiller = run({ id: 't-filler', x: 72, width: 60, autoCount: false, tFiller: 'all',
        items: [{ ...auto('open'), face: { type: 'open', size: null } }] });
      const design = syncRoom(room({ walls: [wall({
        runs: tFillerFirst ? [tFiller, base] : [base, tFiller],
      })] }), settings);
      const details = roomDetails(design, settings);
      expect(details).toHaveLength(1);
      const view = resolveWall(design, design.walls[0]);
      const subject = view.runs.find(({ id }) => id === 'base');
      expect(details[0]).toEqual(toeKickDetail(design, view, subject, settings));
      expect(details[0].subtitle).toBe('4" TOE KICK - 3" SETBACK');
      expect(details[0].parts[3].loop.points[0][0]).toBe(subject.depth + settings.bumperThickness);
      expect(details[0].labels[2].text).toBe('CABINET DOOR');
    }
  }
});

it('draws an open box without a face and labels the face for T-filler-only rooms (DT1.1)', () => {
  const settings = { ...DEFAULT_SETTINGS };
  for (const tFillers of [['none', 'none'], ['all', 'all'], ['all', 'none']]) {
    const design = syncRoom(room({ walls: [wall({ runs: tFillers.map((tFiller, index) => run({
      id: `run-${index}`, x: index * 72, width: 60, autoCount: false, tFiller,
      items: [{ ...auto(`open-${index}`), face: { type: 'open', size: null } }],
    })) })] }), settings);
    const details = roomDetails(design, settings);
    expect(details).toHaveLength(1);
    const detail = details[0];
    expect(detail.subtitle).toBe('4" TOE KICK - 3" SETBACK');
    if (tFillers.every((tFiller) => tFiller === 'all')) {
      expect(detail.parts).toHaveLength(4);
      expect(detail.labels.map(({ text }) => text)).toEqual(['TOE KICK', 'CABINET BOTTOM', 'T-FILLER']);
    } else {
      expect(detail.parts).toHaveLength(3);
      expect(detail.labels.map(({ text }) => text)).toEqual(['TOE KICK', 'CABINET BOTTOM']);
      expect(detail.window.maxX).toBe(25.5);
      expect(detail.dims[1].at).toBe(24.75);
      expect(detail.lines[0].end).toEqual([25.5, 0]);
    }
  }
});

it('puts the wood top overhang dimension at the front of a rounded nosing (DT7.1)', () => {
  const bullnose = {
    id: 'bn1', name: 'Bullnose', kind: 'nosing',
    geometry: {
      units: 'in', points: { a: [0, 0], b: [0.25, 0], c: [0.25, -1.5], d: [0, -1.5] },
      loops: [{ id: 'L1', closed: true, segs: [
        { type: 'line', from: 'a', to: 'b' },
        { type: 'arc', from: 'b', to: 'c', center: [0.25, -0.75], ccw: false },
        { type: 'line', from: 'c', to: 'd' },
        { type: 'line', from: 'd', to: 'a' },
      ] }],
    },
    drawnPoints: { elevation: ['b'] },
  };
  const settings = { ...DEFAULT_SETTINGS, sectionProfiles: [bullnose],
    defaultProfile: { ...DEFAULT_SETTINGS.defaultProfile, nosingProfileId: 'bn1' } };
  const design = syncRoom(room({ walls: [wall({ runs: [run({
    cabinetTypeId: CABINET_TYPE_IDS.BASE, width: 60, autoCount: false, top: 'wood',
    items: [{ ...auto('front'), face: { type: 'door', size: null } }],
  })] })] }), settings);
  const view = resolveWall(design, design.walls[0]);
  const detail = woodTopDetail(design, view, view.runs[0], settings);
  const overhang = detail.dims.find(({ angle }) => angle === 0);
  const vertices = detail.parts[0].loop.points.map(([x]) => x);
  expect(overhang.p2[0]).toBeGreaterThan(Math.max(...vertices));
  expect(overhang.p2[0]).toBeCloseTo(detail.window.maxX - 1.5, 6);
  expect(overhang.p2[1]).toBeCloseTo(35.25, 6);
});

it('measures a crown projection to the front of a rounded crown (DT7.2)', () => {
  const base = profiles.find(({ id }) => id === 'cr45');
  const rounded = { ...base, id: 'cr45r', geometry: { ...base.geometry, loops: [{ ...base.geometry.loops[0],
    segs: base.geometry.loops[0].segs.map((seg) => (seg.from === 'b'
      ? { type: 'arc', from: 'b', to: 'c', center: [3, -0.5], ccw: false } : seg)) }] } };
  const settings = { ...DEFAULT_SETTINGS, sectionProfiles: [...profiles, rounded],
    defaultProfile: { ...DEFAULT_SETTINGS.defaultProfile, wallHeight: 96,
      crownProfileId: 'cr45r', topMoldProfileId: 'tm3' } };
  const design = syncRoom(room({ walls: [wall({ runs: [run({
    cabinetTypeId: CABINET_TYPE_IDS.UPPER, z: 54, height: 36, depth: 12, width: 60, autoCount: false,
    items: [{ ...auto('front'), face: { type: 'door', size: null } }],
  })] })] }), settings);
  const view = resolveWall(design, design.walls[0]);
  const projection = crownDetail(design, view, view.runs[0], settings).dims.find(({ angle }) => angle === 0);
  expect(projection).toEqual({ p1: [12.875, 89.875], p2: [16.625, 95.5], angle: 0, at: 89.125, text: '3 3/4"' });
});
