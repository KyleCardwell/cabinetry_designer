import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { auto, room as buildRoom, run, wall as buildWall } from '../../../test/builders.js';
import { CABINET_TYPE_IDS, DEFAULT_SETTINGS } from '../constants.js';
import { DEFAULT_DOOR_STYLE } from '../doorStyles.js';
import { endViewDrawing, endViewHost, endViewLetters, endViews, endViewTitle } from '../endViews.js';
import { toDrawingPayload } from '../drawingPayload.js';
import { syncRoom } from '../room.js';
import { S, legShape, noEnds } from './fixtures/legs.js';
import { goldenRooms } from './helpers/goldenRooms.js';

const stored = JSON.parse(readFileSync(new URL('./fixtures/room9b.json', import.meta.url), 'utf8'));
const settings = { ...DEFAULT_SETTINGS, ...stored.settingsOverrides };
const synced = syncRoom(stored, settings);
const peninsula = synced.walls.find(({ name }) => name === 'Wall 4');
const span = ({ x, width }) => [x, x + width];

describe('end view of the Room 9b peninsula (EV1)', () => {
  const view = endViewDrawing(synced, { kind: 'wall', wallId: peninsula.id, endpoint: 'end' }, settings);

  it('measures the view and draws no wall outline at a free wall end', () => {
    expect(view.length).toBeCloseTo(33.3125);
    expect(view.wallPlane).toBeCloseTo(28.6875);
    expect(view.sides).toEqual({ left: false, right: false, top: false });
  });

  it('draws one wall end panel in front of every box and face, with its stiles and rails', () => {
    const panels = view.parts.filter(({ kind }) => kind === 'end_panel');
    expect(panels).toHaveLength(1);
    expect(panels[0].x).toBeCloseTo(3.8125);
    expect(panels[0].width).toBeCloseTo(25.6875);
    expect(panels[0]).toMatchObject({ z: 4, height: 24.5, panelOf: `wall:${peninsula.id}:end` });
    for (const part of view.parts.filter(({ kind }) => kind === 'profile')) {
      expect(panels[0].front).toBeGreaterThan(part.front);
    }
    const { openings } = view.doorDetails.find(({ partId }) => partId === panels[0].id);
    expect(openings[0]).toMatchObject({ x: 6.8125, z: 7, height: 18.5 });
  });

  it('joins the two faces\' countertop and furniture base into one each, in front of the end panel (EV3.1)', () => {
    const [top, base] = ['countertop', 'furniture_base'].map((kind) => view.parts.filter((part) => part.kind === kind));
    expect(top.map(span)).toEqual([[3.0625, 30.25]]);
    expect(base.map(span)).toEqual([[3, 30.3125]]);
    const [panel] = view.parts.filter(({ kind }) => kind === 'end_panel');
    expect(top[0].front).toBeGreaterThanOrEqual(panel.front);
    expect(base[0].front).toBeGreaterThanOrEqual(panel.front);
    expect(view.length).toBeCloseTo(33.3125);
  });
});

describe('end view of one run on a wall with a base and a tall run (EV1)', () => {
  const base = run({ id: 'base', x: 0, width: 60, anchors: { left: true, right: false } });
  const tall = run({ id: 'tall', cabinetTypeId: CABINET_TYPE_IDS.TALL, x: 60, width: 30, z: 0, height: 84,
    depth: 24, anchors: { left: false, right: false } });
  const room = syncRoom(buildRoom({ walls: [buildWall({ runs: [base, tall] })] }), DEFAULT_SETTINGS);
  const ids = (parts, runId) => parts.filter((part) => part.runId === runId);
  const wallId = room.walls[0].id;

  it('draws the run farther along behind the subject, farther from the viewer', () => {
    const drawn = endViewDrawing(room, { kind: 'run', wallId, runId: 'base', side: 'left' }, DEFAULT_SETTINGS);
    expect(new Set(drawn.parts.map(({ runId }) => runId))).toEqual(new Set(['base', 'tall']));
    const [tallParts, baseParts] = [ids(drawn.parts, 'tall'), ids(drawn.parts, 'base')];
    for (const near of baseParts) for (const far of tallParts) expect(far.front).toBeLessThan(near.front);
  });

  it('leaves out a run nearer the viewer than the subject\'s outer edge', () => {
    const drawn = endViewDrawing(room, { kind: 'run', wallId, runId: 'tall', side: 'left' }, DEFAULT_SETTINGS);
    expect(new Set(drawn.parts.map(({ runId }) => runId))).toEqual(new Set(['tall']));
  });

  it('puts the wall face at the edge the viewer is nearest to', () => {
    const left = endViewDrawing(room, { kind: 'run', wallId, runId: 'base', side: 'left' }, DEFAULT_SETTINGS);
    const right = endViewDrawing(room, { kind: 'run', wallId, runId: 'tall', side: 'right' }, DEFAULT_SETTINGS);
    expect(left.wallPlane).toBe(0);
    expect(left.sides).toEqual({ left: true, right: false, top: true });
    expect(right.wallPlane).toBeCloseTo(right.length);
    expect(right.sides).toEqual({ left: false, right: true, top: true });
  });
});

const panelEnd = { type: 'end_panel', width: null };
const roomOf = (walls) => syncRoom(buildRoom({ walls }), DEFAULT_SETTINGS);
const listOf = (room) => endViews(room, DEFAULT_SETTINGS);
const byLabel = (list) => Object.fromEntries(list.map((entry) => [entry.label, entry]));
const shownKeys = (list) => list.filter(({ shown }) => shown).map(({ key }) => key);

it.each([
  { name: 'matching legs and panels', fit: 'between', reasons: [null, 'match'] },
  { name: 'square legs on the right', fit: 'between', square: true, reasons: [null, null] },
  { name: 'another run three inches past the legs', fit: 'between', closed: true, reasons: [null, 'closed'] },
  { name: 'legs without a panel', reasons: [null, 'match'] },
])('lists and matches run ends with $name (EV4)', ({ fit, square, closed, reasons }) => {
  const options = { ...DEFAULT_SETTINGS, runFlex: 0, shapes: [legShape()] };
  const right = square ? { square: {}, height: 'full', x: 0, y: 0 } : S;
  const synced = syncRoom(buildRoom({ walls: [buildWall({ runs: [run({ id: 'R', x: 30, width: 36,
    ends: noEnds, autoCount: false, items: [auto('cabinet')],
    endLegs: {
      left: { legs: 'both', front: S, back: S, ...(fit ? { fit } : {}) },
      right: { legs: 'both', front: right, back: right, ...(fit ? { fit } : {}) },
    },
  }), ...(closed ? [run({ id: 'next', x: 69, width: 36, ends: noEnds })] : [])] })] }), options);
  const list = endViews(synced, options);
  expect(list.map(({ key }) => key)).toEqual(['run:R:left', 'run:R:right']);
  expect(list.map(({ reason }) => reason)).toEqual(reasons);
  expect(list.map(({ shown }) => shown)).toEqual(reasons.map((reason) => reason === null));
  if (reasons[1] === 'match') expect(list[1].in).toBe(list[0].key);
});

it.each(['N2', 'island with legs at both ends', 'island with legs at one end'])(
  'gives leg ends their own view in %s (EV4)', (scenario) => {
    const options = scenario === 'N2' ? goldenRooms().find(({ key }) => key === 'N2').load()
      : { settings: { ...DEFAULT_SETTINGS, runFlex: 0, shapes: [legShape()] },
        room: buildRoom({ walls: [buildWall({ x2: 36, runs: [run({ id: 'R', width: 36,
          ends: { left: panelEnd, right: panelEnd }, anchors: { left: true, right: true },
          endLegs: { left: { legs: 'both', front: S, back: S },
            ...(scenario === 'island with legs at both ends' ? { right: { legs: 'both', front: S, back: S } } : {}) },
        })] })] }) };
    const synced = syncRoom(options.room, options.settings);
    const list = endViews(synced, options.settings);
    if (scenario === 'N2') {
      const byName = byLabel(list);
      expect(byName['Wall 3 right end']).toMatchObject({ shown: true, reason: null });
      for (const side of ['left', 'right']) {
        expect(byName[`Wall 2 ${side} end`]).toMatchObject({ reason: 'match', in: byName['Wall 1 left end, base 1'].key });
      }
      expect(endViewLetters(synced, options.settings).get(byName['Wall 3 right end'].key)).toBe('C1');
    } else {
      expect(list.map(({ key }) => key)).toEqual(['wall:wall-1:start', 'wall:wall-1:end']);
      expect(list.map(({ reason }) => reason)).toEqual([null, scenario.endsWith('both ends') ? 'match' : null]);
    }
  },
);

/** An upper over a base on one wall, same x, door-style panels on the open ends in `ends`. */
function stack({ left = true, right = false, rightBase = panelEnd } = {}) {
  const ends = (end) => ({ left: left ? end : { type: 'filler', width: null },
    right: right ? end : { type: 'filler', width: null } });
  const base = run({ id: 'base', x: 0, width: 60, ends: ends(panelEnd) });
  const upper = run({ id: 'upper', cabinetTypeId: CABINET_TYPE_IDS.UPPER, x: 0, width: 60, z: 54, height: 30,
    depth: 12, ends: ends(panelEnd) });
  if (right) base.ends.right = { width: null, ...rightBase };
  const room = roomOf([buildWall({ runs: [base, upper] })]);
  return { ...room, doorStyles: [{ ...DEFAULT_DOOR_STYLE, id: 'wide', stiles: { left: 5, right: 5 } }] };
}

describe('which ends get a view (EV2)', () => {
  const second = syncRoom({ ...stored, elevationOptions: {
    ...stored.elevationOptions, [synced.walls.find(({ name }) => name === 'Wall 2').id]: { returns: 'end' },
  } }, settings);
  const keyOf = `wall:${peninsula.id}:end`;
  const wall2Id = synced.walls.find(({ name }) => name === 'Wall 2').id;

  it('shows a free wall end unless its panel is drawn whole in an elevation, unless turned on', () => {
    const entry = (room) => endViews(room, settings).find(({ key }) => key === keyOf);
    expect(entry(synced)).toMatchObject({ shown: true, reason: null, choice: 'auto', label: 'Wall 4 end' });
    expect(entry(second)).toMatchObject({ shown: false, reason: 'drawn', in: wall2Id });
    const forced = syncRoom({ ...second, endViews: { [keyOf]: 'on' } }, settings);
    expect(entry(forced)).toMatchObject({ shown: true, choice: 'on', reason: null });
  });

  it('shows one view for an upper over a base, the other end panel drawn in it', () => {
    const list = listOf(stack());
    expect(shownKeys(list)).toHaveLength(1);
    expect(list.filter(({ reason }) => reason === 'drawn')).toHaveLength(1);
    expect(list.find(({ reason }) => reason === 'drawn').in).toBe(shownKeys(list)[0]);
  });

  it('matches the right ends to the left ends unless one of them differs', () => {
    const same = listOf(stack({ right: true }));
    expect(shownKeys(same)).toHaveLength(1);
    expect(same.filter(({ reason }) => reason === 'match')).toHaveLength(2);
    const changed = listOf(stack({ right: true, rightBase: { type: 'end_panel', styleId: 'wide' } }));
    expect(shownKeys(changed)).toHaveLength(2);
  });

  it('gives a separate tall run on another wall its own view', () => {
    const tall = run({ id: 'tall', cabinetTypeId: CABINET_TYPE_IDS.TALL, x: 0, width: 30, z: 0, height: 84, depth: 24,
      ends: { left: panelEnd, right: { type: 'filler', width: null } } });
    const base = stack().walls[0];
    const room = roomOf([base, buildWall({ id: 'wall-2', y1: 200, y2: 200, runs: [tall] })]);
    expect(shownKeys(listOf(room))).toHaveLength(2);
  });

  it('matches the two ends of an island with equal depths and the same panels', () => {
    const both = run({ id: 'island', x: 0, width: 60, anchors: { left: true, right: true },
      ends: { left: panelEnd, right: panelEnd } });
    const list = listOf(roomOf([buildWall({ runs: [both] })]));
    expect(list.map(({ key }) => key)).toEqual(['wall:wall-1:start', 'wall:wall-1:end']);
    expect(list.map(({ reason }) => reason)).toEqual([null, 'match']);
    expect(list[1].in).toBe(list[0].key);
  });

  it('leaves a run end panel 3" from the next run closed', () => {
    const near = run({ id: 'near', x: 0, width: 60, ends: { left: { type: 'filler', width: null }, right: panelEnd } });
    const far = run({ id: 'far', x: 63.75, width: 40 });
    const list = listOf(roomOf([buildWall({ runs: [near, far] })]));
    expect(byLabel(list)['Wall 1 right end']).toMatchObject({ shown: false, reason: 'closed' });
  });
});

describe('end view elevations in the payload (EV3)', () => {
  const wall2 = { ...stored.elevationOptions, [synced.walls.find(({ name }) => name === 'Wall 2').id]: { returns: 'end' } };
  const second = syncRoom({ ...stored, elevationOptions: wall2 }, settings);

  it.each([
    { name: 'names the shown side view after its host', room: synced, count: 4 },
    { name: 'leaves out an end whose panel an elevation already draws', room: second, count: 3 },
  ])('$name', ({ room, count }) => {
    const { elevations } = toDrawingPayload(room, settings);
    expect(elevations).toHaveLength(count);
    if (count === 3) return;
    expect(elevations[2]).toMatchObject({ letter: 'B1', title: 'Side View B1', wallLabel: 'Wall 4 end',
      endView: { left: false, right: false, top: false, of: peninsula.id }, marks: [],
      partNumbers: [expect.objectContaining({ text: '20' })] });
    expect(elevations.filter(({ endView }) => !endView).map(({ letter }) => letter)).toEqual(['A', 'B', 'C']);
  });
});

it.each([
  {
    name: 'the stored peninsula', room: synced, settings,
    expected: [['A', 'Wall 2 · Wall 2'], ['B', 'Wall 4 · Wall 4'], ['B1', 'Wall 4 end'], ['C', 'Wall 4 · Wall 4']],
    keys: [synced.walls.find(({ name }) => name === 'Wall 2').id, peninsula.id,
      `wall:${peninsula.id}:end`, `${peninsula.id}:back`],
    hosts: [[`wall:${peninsula.id}:end`, peninsula.id, 'right']],
  },
  {
    name: 'different panels on both open run ends',
    room: syncRoom(buildRoom({
      doorStyles: [{ ...DEFAULT_DOOR_STYLE, id: 'wide', stiles: { left: 5, right: 5 } }],
      walls: [buildWall({ runs: [run({ id: 'both', width: 60, ends: {
        left: panelEnd, right: { ...panelEnd, styleId: 'wide' },
      } })] })],
    }), DEFAULT_SETTINGS),
    settings: DEFAULT_SETTINGS,
    expected: [['A1', 'Wall 1 left end'], ['A', 'Wall 1'], ['A2', 'Wall 1 right end']],
    keys: ['run:both:left', 'wall-1', 'run:both:right'],
    hosts: [['run:both:left', 'wall-1', 'left'], ['run:both:right', 'wall-1', 'right']],
  },
  {
    name: 'a run on the second combined face',
    room: syncRoom(buildRoom({
      wallOrder: ['X', 'Y', 'Z'],
      walls: [
        buildWall({ id: 'X', runs: [run({ id: 'x', width: 60 })] }),
        buildWall({ id: 'Y', y1: 200, y2: 200, runs: [run({ id: 'y', width: 60,
          ends: { left: { type: 'filler', width: null }, right: panelEnd } })] }),
        buildWall({ id: 'Z', y1: 400, y2: 400, runs: [run({ id: 'z', width: 60 })] }),
      ],
      combinedElevations: [{ id: 'XY', on: true, faces: ['X', 'Y'] }],
    }), DEFAULT_SETTINGS),
    settings: DEFAULT_SETTINGS,
    expected: [['A', 'Wall 1, Wall 2'], ['A1', 'Wall 2 right end'], ['B', 'Wall 3']],
    keys: ['X', 'run:y:right', 'Z'],
    hosts: [['run:y:right', 'X', 'right']],
  },
])('names and orders side views beside their host for $name (EV5.1)', ({ room, settings, expected, keys, hosts }) => {
  const { elevations, plan } = toDrawingPayload(room, settings);
  expect(elevations.map(({ letter, wallLabel }) => [letter, wallLabel])).toEqual(expected);
  expect(elevations.map(({ key }) => key)).toEqual(keys);
  const views = endViews(room, settings);
  const letters = endViewLetters(room, settings);
  for (const [key, host, side] of hosts) {
    expect(endViewHost(room, views.find((view) => view.key === key).end)).toEqual({ key: host, side });
    const letter = letters.get(key);
    expect(elevations.find((view) => view.key === key)).toMatchObject({
      letter, title: endViewTitle(letter), endView: { of: host },
    });
    expect(plan.marks.filter(({ kind }) => kind === 'elevation').map(({ text }) => text)).toContain(letter);
  }
});

describe('end view drawing fixes (EV3.1)', () => {
  const end = (room, key) => endViewDrawing(room, key, DEFAULT_SETTINGS);

  it('starts a run\'s box and faces at its end panel\'s inner face', () => {
    const room = stack();
    const view = end(room, { kind: 'run', wallId: 'wall-1', runId: 'base', side: 'left' });
    const panel = view.parts.find(({ kind }) => kind === 'end_panel');
    expect(panel.front - panel.back).toBeCloseTo(13 / 16);
    for (const part of view.parts.filter((part) => part.kind === 'profile' && part.runId === panel.runId)) {
      expect(part.front).toBeCloseTo(panel.front - 13 / 16);
    }
  });

  it('puts one island countertop in front of a 4 1/2" wing wall', () => {
    const front = run({ id: 'front', x: 0, width: 60, anchors: { left: true, right: true } });
    const back = run({ id: 'back', x: 0, width: 60, wallSide: 'back', anchors: { left: true, right: true } });
    const room = roomOf([buildWall({ thickness: 4.5, runs: [front, back] })]);
    const view = end(room, { kind: 'wall', wallId: 'wall-1', endpoint: 'end' });
    const tops = view.parts.filter(({ kind }) => kind === 'countertop');
    expect(tops).toHaveLength(1);
    expect(tops[0].front).toBeGreaterThanOrEqual(view.parts.find(({ kind }) => kind === 'wing_wall').front);
  });

  it('draws a projection between the subject run and the run past it', () => {
    const base = run({ id: 'base', x: 0, width: 30, ends: { left: panelEnd, right: { type: 'filler', width: null } } });
    const upper = run({ id: 'upper', cabinetTypeId: CABINET_TYPE_IDS.UPPER, x: 48, width: 40, z: 54, height: 30,
      depth: 12 });
    const wall = buildWall({ runs: [base, upper], recesses: [{ id: 'proj', kind: 'projection', wallSide: 'front',
      offset: 30, width: 18, bottom: 0, height: null, depth: 18 }] });
    const view = end(roomOf([wall]), { kind: 'run', wallId: 'wall-1', runId: 'base', side: 'left' });
    const projection = view.parts.find(({ kind }) => kind === 'projection');
    const front = (runId) => Math.max(...view.parts.filter((part) => part.runId === runId).map((part) => part.front));
    expect(span(projection)).toEqual([0, 18]);
    expect(projection.front).toBeLessThan(front('base'));
    expect(projection.front).toBeGreaterThan(Math.min(...view.parts.filter((part) => part.runId === 'upper')
      .map((part) => part.front)));
  });
});

describe('closed ends, unique labels and one view per look (EV3.1)', () => {
  const filler = { type: 'filler', width: null };
  const rightPanel = { left: filler, right: panelEnd };
  const projection = (offset) => ({ id: 'proj', kind: 'projection', wallSide: 'front', offset, width: 18,
    bottom: 0, height: null, depth: 12 });
  const base = (id, extra = {}) => run({ id, x: 0, width: 60, ends: rightPanel, ...extra });
  const upperOf = (id, extra = {}) => run({ id, cabinetTypeId: CABINET_TYPE_IDS.UPPER, x: 0, width: 60, z: 54,
    height: 30, depth: 12, ends: rightPanel, ...extra });
  const wallOf = (id, runs, extra = {}) => buildWall({ id, y1: id === 'wall-1' ? 0 : 200, y2: id === 'wall-1' ? 0 : 200,
    runs, ...extra });

  it.each([
    { name: 'a recess side', wall: { recesses: [{ id: 'rec', kind: 'recess', wallSide: 'front', offset: 20, width: 40,
      bottom: 0, height: null, depth: 6 }] }, run: { x: 20, width: 40, recessId: 'rec' }, reason: 'closed' },
    { name: 'a projection side', wall: { recesses: [projection(60)] }, run: {}, reason: 'closed' },
    { name: 'a projection 12" away', wall: { recesses: [projection(72)] }, run: {}, reason: null },
  ])('treats an end panel by $name as closed unless it is 12" off (EV3.1)', ({ wall, run: extra, reason }) => {
    const room = roomOf([wallOf('wall-1', [base('a', extra)], wall)]);
    expect(listOf(room)[0].reason).toBe(reason);
  });

  it('numbers two same-type ends on one wall (EV3.1)', () => {
    const left = (id, x) => run({ id, x, width: 60, ends: { left: panelEnd, right: filler } });
    const list = listOf(roomOf([wallOf('wall-1', [left('a', 0), left('b', 100)])]));
    expect(list.map(({ label }) => label)).toEqual(['Wall 1 left end, base 1', 'Wall 1 left end, base 2']);
  });

  it.each([
    { name: 'matches open base ends of different height', second: { height: 22 }, shown: 1 },
    { name: 'separates an end with a mid rail', second: {}, shown: 2,
      right: { type: 'end_panel', width: null, sizes: { layout: { split: 'rows', children: [{}, {}] } } } },
  ])('$name (EV3.1)', ({ second, right, shown }) => {
    const two = base('b', { ...second, ...(right ? { ends: { left: filler, right } } : {}) });
    const room = roomOf([wallOf('wall-1', [base('a')]), wallOf('wall-2', [two])]);
    expect(shownKeys(listOf(room))).toHaveLength(shown);
  });

  it('shows the upper over a base once and matches a lone upper to it (EV3.1)', () => {
    const room = roomOf([wallOf('wall-1', [upperOf('lone')]), wallOf('wall-2', [base('b'), upperOf('u')])]);
    const list = listOf(room);
    expect(list.filter(({ shown }) => shown).map(({ end }) => end.wallId)).toEqual(['wall-2']);
    expect(list.find(({ end }) => end.wallId === 'wall-1')).toMatchObject({ shown: false, reason: 'match' });
  });

  it('gives an upper whose end panel runs to the floor its own view (EV3.1)', () => {
    const long = upperOf('long', { z: 0, height: 84 });
    const room = roomOf([wallOf('wall-1', [upperOf('plain')]), wallOf('wall-2', [long])]);
    expect(shownKeys(listOf(room))).toHaveLength(2);
  });
});
