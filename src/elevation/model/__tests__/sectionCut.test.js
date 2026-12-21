import { expect, it } from 'vitest';
import { fixed, room, run, wall } from '../../../test/builders.js';
import { newAccessory } from '../accessories.js';
import { findLeaf } from '../cellTree.js';
import { CABINET_TYPE_IDS, DEFAULT_SETTINGS } from '../constants.js';
import { FACE_PRESETS } from '../facePresets.js';
import { rectangle } from '../libraryShapes.js';
import { resolveWall, syncRoom } from '../room.js';
import { runScene } from '../runScene.js';
import { cutCabinetPieces } from '../sectionCut.js';
import { wallInteriorData } from '../shelves.js';

const settings = { ...DEFAULT_SETTINGS, runFlex: 0 };
const ends = { left: { type: 'none' }, right: { type: 'none' } };
const preset = (key) => structuredClone(FACE_PRESETS.find((entry) => entry.key === key).face);
const source = room({ walls: [wall({ thickness: 4.5, height: 96, runs: [
  run({ id: 'base', width: 72, ends, autoCount: false,
    items: [{ ...fixed('b1', 24), face: preset('df_d') }, fixed('b2', 48)] }),
  run({ id: 'upper', cabinetTypeId: CABINET_TYPE_IDS.UPPER, width: 60, z: 54, height: 30,
    depth: 12, ends, autoCount: false, items: [fixed('u1', 60)] }),
  run({ id: 'tall', cabinetTypeId: CABINET_TYPE_IDS.TALL, x: 96, width: 24, z: 4, height: 80,
    depth: 24, ends, autoCount: false, items: [{ ...fixed('t1', 24), face: preset('2d') }] }),
] })] });

// Hand-checked EV7.1 anchors: piece, bottom, top, back, front, optional dado outline.
const top = ['top', 33.75, 34.5, 0, 24, [
  [0, 33.75, 0], [0.75, 33.75, 0], [0.75, 34, 0], [1, 34, 0],
  [1, 33.75, 0], [24, 33.75, 0], [24, 34.5, 0], [0, 34.5, 0],
]];
const bottom = ['bottom', 4, 4.75, 0, 24, [
  [0, 4, 0], [24, 4, 0], [24, 4.75, 0], [1, 4.75, 0],
  [1, 4.5, 0], [0.75, 4.5, 0], [0.75, 4.75, 0], [0, 4.75, 0],
]];
const back = ['back', 4.5, 34, 0.75, 1];
const upperTop = ['top', 83.25, 84, 0, 12, [
  [0, 83.25, 0], [0.75, 83.25, 0], [0.75, 83.5, 0], [1, 83.5, 0],
  [1, 83.25, 0], [12, 83.25, 0], [12, 84, 0], [0, 84, 0],
]];
const drawer = ['face', 28.375, 34.25, 24.0625, 24.875];
const drawerBox = ['drawer_box', 28.875, 33.125, 3.0625, 24.0625];
const door = ['face', 4.125, 28.25, 24.0625, 24.875];
const upperParts = [
  upperTop, ['bottom', 54, 54.75, 0, 12, [
    [0, 54, 0], [12, 54, 0], [12, 54.75, 0], [1, 54.75, 0],
    [1, 54.5, 0], [0.75, 54.5, 0], [0.75, 54.75, 0], [0, 54.75, 0],
  ]],
  ['back', 54.5, 83.5, 0.75, 1], ['shelf', 68.625, 69.375, 1, 11.875],
];
const insetParts = [top, ['bottom', 4.75, 5.5, 0, 24, [
  [0, 4.75, 0], [24, 4.75, 0], [24, 5.5, 0], [1, 5.5, 0],
  [1, 5.25, 0], [0.75, 5.25, 0], [0.75, 5.5, 0], [0, 5.5, 0],
]], ['side_beyond', 4, 4.75, 0, 24], ['back', 5.25, 34, 0.75, 1],
...[[4, 5.5], [26.5, 28], [33, 34.5]].map(([z, end]) => ['rail', z, end, 24, 24.8125]),
['face', 28, 33, 24, 24.8125], ['face', 5.5, 26.5, 24, 24.8125],
['drawer_box', 28.5625, 31.8125, 3, 24]];
const kinds = { shelf: 'shelf', nosing: 'shelf', stile: 'frame', rail: 'frame', mullion: 'frame', face: 'face' };

it.each([
  { behavior: 'cuts a plain accessory at its placed height', s: 36, expected: [19.75, 29.75, 6, 24] },
  { behavior: 'sees a plain accessory beside the cut looking toward it', s: 25,
    expected: [19.75, 29.75, 6, 24], beyond: true },
  { behavior: 'omits a plain accessory beside the cut looking away', s: 25, right: false },
  { behavior: 'cuts a shaped accessory at its depth anchor', s: 36, shaped: true,
    expected: [24.75, 34.75, 5, 23] },
])('$behavior (EV9.1)', ({ s, right = true, shaped, expected, beyond }) => {
  const shape = { id: 'accessory-shape', name: 'Accessory shape', kind: 'accessory',
    version: 1, archived: false, box: { x: 0, y: 0, z: 0, w: 20, d: 18, h: 10 },
    stretch: {}, views: { front: rectangle(0, 0, 20, 10, 'p', 'box') } };
  const accessory = { ...newAccessory([], 'accessory'), attachesTo: 'section',
    size: { width: 20, height: 10, depth: 18 }, depthAnchor: { at: 'front', offset: 0 },
    ...(shaped ? { shapeId: shape.id, depthAnchor: { at: 'front', offset: 1 } } : {}) };
  const effective = { ...settings, accessories: [accessory], shapes: [shape] };
  const subject = structuredClone(source);
  findLeaf(subject.walls[0].runs[0].grid, 'b2').interior = { direction: 'horizontal',
    children: [{ accessories: [{ accessoryId: accessory.id, fromBottom: 20 }] }, {}],
    dividers: [{ kind: 'double_partition' }] };
  const synced = syncRoom(subject, effective);
  const w = synced.walls[0];
  const pieces = cutCabinetPieces(synced, w, 'front', resolveWall(synced, w).runs[0], ['b2'], s, right, effective)
    .filter(({ piece }) => piece === 'accessory');
  if (!expected) expect(pieces).toEqual([]);
  else {
    expect(pieces).toHaveLength(1);
    const [piece] = pieces;
    expect(piece.kind).toBe('accessory');
    expect([piece.z, piece.z + piece.height, piece.back, piece.front]).toEqual(expected);
    expect(piece.beyond).toBe(beyond);
    expect(piece.accessory).toEqual(shaped ? { shape, mirror: false } : undefined);
  }
});

it.each([
  { behavior: 'cuts a drawer box against its Euro front', id: 'b1', s: 12, count: 7,
    piece: 'drawer_box', expected: [28.875, 33.125, 3.0625, 24.0625] },
  { behavior: 'sees a drawer box beside the cut looking toward it', id: 'b1', s: 0.875,
    piece: 'drawer_box', expected: [28.875, 33.125, 3.0625, 24.0625], beyond: true },
  { behavior: 'omits a drawer box beside the cut looking away', id: 'b1', s: 0.875,
    right: false, piece: 'drawer_box' },
  { behavior: 'cuts a drawer box against its inset front', id: 'b1', s: 12, inset: true,
    piece: 'drawer_box', front: 24 },
  { behavior: 'cuts a roll-out flush with the cabinet box front', id: 'b2', s: 36, rollout: true,
    piece: 'rollout', expected: [5.3125, 9.5625, 3, 24] },
  { behavior: 'cuts a shorter sink roll-out', id: 'b2', s: 36, rollout: true, sink: true,
    piece: 'rollout', expected: [5.3125, 9.5625, 6, 24] },
])('$behavior (EV9)', ({ id, s, count, right = true, inset, rollout, sink, piece, expected, beyond, front }) => {
  const subject = structuredClone(source);
  if (inset) subject.style = { cabinetStyleId: 14 };
  const leaf = findLeaf(subject.walls[0].runs[0].grid, id);
  if (rollout) leaf.interior = { direction: 'horizontal',
    children: [{ rollouts: { count: 1 } }, {}], dividers: [{ kind: 'partition' }] };
  if (sink) leaf.purpose = 'sink';
  const synced = syncRoom(subject, settings);
  const w = synced.walls[0];
  const pieces = cutCabinetPieces(synced, w, 'front', resolveWall(synced, w).runs[0], [id], s, right, settings);
  if (count) expect(pieces).toHaveLength(count);
  const boxes = pieces.filter((entry) => entry.piece === piece);
  if (!expected && front === undefined) expect(boxes).toEqual([]);
  else {
    expect(boxes).toHaveLength(1);
    const [box] = boxes;
    expect(box.kind).toBe('profile');
    expect(box.beyond).toBe(beyond);
    expect(box).not.toHaveProperty('numberKey');
    if (expected) expect([box.z, box.z + box.height, box.back, box.front]).toEqual(expected);
    else {
      const data = wallInteriorData(synced, w, 'front', settings).boxes.get(id).boxes[0];
      expect(box).toMatchObject({ z: data.z, height: data.height, back: front - data.depth, front });
    }
  }
});

it.each([
  { behavior: 'cuts the drawer-over-door base', id: 'b1', s: 12,
    expected: [top, bottom, back, ['shelf', 16.15625, 16.90625, 1, 23.875], drawer, door, drawerBox] },
  { behavior: 'cuts the upper', id: 'u1', s: 12,
    expected: [...upperParts, ['face', 53.875, 83.875, 12.0625, 12.875]] },
  { behavior: 'cuts the base side', id: 'b1', s: 0.5,
    expected: [['side', 4, 34.5, 0, 24], drawer, door] },
  { behavior: 'takes the partition at its seam looking right', id: 'b2', s: 47.625,
    expected: [top, bottom, back, ['partition', 4.75, 33.75, 1, 24], ['face', 4.125, 34.25, 24.0625, 24.875]] },
  { behavior: 'leaves the partition at its seam looking left', id: 'b2', s: 47.625, right: false,
    expected: [top, bottom, back, ['face', 4.125, 34.25, 24.0625, 24.875]] },
  { behavior: 'cuts the tall fixed and adjustable shelves', id: 't1', s: 108,
    expected: [['top', 83.25, 84, 0, 24, [
      [0, 83.25, 0], [0.75, 83.25, 0], [0.75, 83.5, 0], [1, 83.5, 0],
      [1, 83.25, 0], [24, 83.25, 0], [24, 84, 0], [0, 84, 0],
    ]], bottom, ['back', 4.5, 83.5, 0.75, 1],
      ['fixed', 43.625, 44.375, 1, 24],
      ...[17.2083, 30.4167, 56.8333, 70.0417].map((z) => ['shelf', z, z + 0.75, 1, 23.875]),
      ['face', 4.125, 43.9375, 24.0625, 24.875], ['face', 44.0625, 83.875, 24.0625, 24.875]] },
  { behavior: 'cuts both sink spreaders', id: 'b1', s: 12, patch: { purpose: 'sink' },
    expected: [['spreader', 33.75, 34.5, 20, 24], ['spreader', 33.75, 34.5, 0, 4, [
      [0, 33.75, 0], [0.75, 33.75, 0], [0.75, 34, 0], [1, 34, 0],
      [1, 33.75, 0], [4, 33.75, 0], [4, 34.5, 0], [0, 34.5, 0],
    ]], bottom, back, drawer, door, ['drawer_box', 28.875, 33.125, 6.0625, 24.0625]] },
  { behavior: 'splits the shelf board from its nosing', id: 'b2', s: 36,
    patch: { face: preset('df_pd'), shelves: { nosing: 'hardwood' } },
    expected: [top, bottom, back, ['shelf', 16.53125, 17.28125, 1, 23.0625],
      ['nosing', 15.78125, 17.28125, 23.0625, 23.875], drawer, door, drawerBox] },
  { behavior: 'cuts the inset rails and raised deck', id: 'b1', s: 12, inset: true,
    expected: insetParts },
  { behavior: 'cuts the inset rails and raised deck looking left', id: 'b1', s: 12, inset: true, right: false,
    expected: insetParts },
  { behavior: 'cuts the inset side and stile', id: 'b1', s: 0.75, inset: true,
    expected: [['side', 4, 34.5, 0, 24], ['stile', 4, 34.5, 24, 24.8125]] },
  { behavior: 'cuts the inset upper frame and door', id: 'u1', s: 12, inset: true,
    expected: [...upperParts, ['rail', 53.25, 54.75, 12, 12.8125], ['rail', 82.5, 84, 12, 12.8125],
      ['face', 54.75, 82.5, 12, 12.8125]] },
  { behavior: 'cuts the island inset back', id: 'b1', s: 12, island: true,
    expected: [top.slice(0, 5), bottom.slice(0, 5), ['back', 4.75, 33.75, 0, 0.75], ['shelf', 18.875, 19.625, 0.75, 23.875],
      ['face', 4.125, 34.25, 24.0625, 24.875]] },
])('$behavior (EV7.1)', ({ id, s, right = true, patch, inset, island, expected }) => {
  const subject = structuredClone(source);
  const storedWall = subject.walls[0];
  const storedRun = storedWall.runs.find((candidate) => findLeaf(candidate.grid, id));
  const leaf = findLeaf(storedRun.grid, id);
  Object.assign(leaf, patch);
  if (inset) subject.style = { cabinetStyleId: 14 };
  if (island) {
    storedWall.x2 = 72;
    storedWall.height = 34.5;
    storedWall.thickness = 0;
    storedWall.thicknessOverride = 0;
    storedWall.runs = [storedRun];
    delete leaf.face;
  }
  const synced = syncRoom(subject, settings);
  const w = synced.walls[0];
  const r = resolveWall(synced, w, 'front').runs.find((candidate) => candidate.id === storedRun.id);
  const pieces = cutCabinetPieces(synced, w, 'front', r, [id], s, right, settings);
  expect(pieces).toHaveLength(expected.length);
  const remaining = [...pieces];
  for (const [piece, z, end, back, front, outline] of expected) {
    const index = remaining.findIndex((entry) => entry.piece === piece && Math.abs(entry.z - z) < 0.0001
      && Math.abs(entry.back - back) < 0.0001);
    expect(index, `${piece} at z ${z}, back ${back}`).toBeGreaterThanOrEqual(0);
    const [actual] = remaining.splice(index, 1);
    expect(actual.kind).toBe(kinds[piece] ?? 'profile');
    expect(actual.z).toBeCloseTo(z, 3);
    expect(actual.z + actual.height).toBeCloseTo(end, 3);
    expect(actual.back).toBeCloseTo(back, 5);
    expect(actual.front).toBeCloseTo(front, 5);
    expect(actual.outline).toEqual(outline);
    expect(actual.beyond).toBe(piece === 'side_beyond' ? true : undefined);
  }
});

it.each([
  { behavior: 'omits the side below a raised deck when the right side is absent', right: true, box: { right: false } },
  { behavior: 'omits the side below a raised deck when the left side is absent', right: false, box: { left: false } },
  { behavior: 'starts the side below a raised deck after an applied back', right: true, box: { back: 'applied' }, back: 0.25 },
])('$behavior (EV7.1)', ({ right, box, back }) => {
  const subject = structuredClone(source);
  subject.style = { cabinetStyleId: 14 };
  findLeaf(subject.walls[0].runs[0].grid, 'b1').box = box;
  const synced = syncRoom(subject, settings);
  const w = synced.walls[0];
  const pieces = cutCabinetPieces(synced, w, 'front', resolveWall(synced, w).runs[0], ['b1'], 12, right, settings);
  const beyond = pieces.filter(({ piece }) => piece === 'side_beyond');
  expect(beyond).toEqual(back === undefined ? [] : [
    { piece: 'side_beyond', kind: 'profile', z: 4, height: 0.75, back, front: 24, beyond: true },
  ]);
});

it.each([
  { behavior: 'notches overlay tops and bottoms for a dadoed back', s: 12,
    patch: { box: { top: 'overlay', bottom: 'overlay' } },
    expected: [top, bottom, back, ['shelf', 16.15625, 16.90625, 1, 23.875], drawer, door, drawerBox] },
  { behavior: 'cuts overlay tops and bottoms over shortened sides with an applied back', s: 0.5,
    patch: { box: { top: 'overlay', bottom: 'overlay', back: 'applied' } }, expected: [
      ['side', 4.75, 33.75, 0.25, 24], ['top', 33.75, 34.5, 0.25, 24],
      ['bottom', 4, 4.75, 0.25, 24], ['back', 4, 34.5, 0, 0.25], drawer, door,
    ] },
  { behavior: 'omits absent tops and bottoms and cuts the back over the full height', s: 12,
    patch: { box: { top: 'none', bottom: 'none' }, interior: { shelves: { count: 0 } } },
    expected: [['back', 4, 34.5, 0, 0.75], drawer, door, drawerBox] },
  { behavior: 'cuts double fixed shelves as separate parts at their typed depth', s: 12,
    patch: { interior: { direction: 'vertical', children: [{ shelves: { count: 0 } }, { shelves: { count: 0 } }],
      dividers: [{ kind: 'double_fixed', at: 12, depth: 6 }] } },
    expected: [top, bottom, back, ['fixed', 15.25, 16, 18, 24], ['fixed', 16, 16.75, 18, 24], drawer, door, drawerBox] },
])('$behavior (EV7.1)', ({ s, patch, expected }) => {
  const subject = structuredClone(source);
  Object.assign(findLeaf(subject.walls[0].runs[0].grid, 'b1'), patch);
  const synced = syncRoom(subject, settings);
  const w = synced.walls[0];
  const pieces = cutCabinetPieces(synced, w, 'front', resolveWall(synced, w).runs[0], ['b1'], s, true, settings);
  const extents = pieces.map(({ piece, z, height, back, front, outline }) => [piece, z, z + height, back, front,
    ...(outline ? [outline] : [])]);
  expect(extents).toHaveLength(expected.length);
  expect(extents).toEqual(expect.arrayContaining(expected));
});

it('requests a solid column for a blind cabinet (EV7)', () => {
  const subject = syncRoom(room({ walls: [wall({ runs: [run({ id: 'blind', width: 48,
    ends: { left: { type: 'blind' }, right: ends.right }, blind: { left: 48 },
    autoCount: false, items: [fixed('blind-cabinet', 24)],
  })] })] }), settings);
  const w = subject.walls[0];
  const view = resolveWall(subject, w, 'front');
  const r = view.runs[0];
  const cabinet = runScene(subject, view, r, settings).cells.pieces.find(({ id }) => id === 'blind-cabinet');
  expect(cutCabinetPieces(subject, w, 'front', r, [cabinet.id], cabinet.x + cabinet.width / 2, true, settings)).toBeNull();
});

it.each([
  { behavior: 'cuts the middle of three equally spaced hooks', qty: 3, x: 15, at: 'front' },
  { behavior: 'cuts a plain hook at its centered depth', qty: 1, x: 14.5, at: 'centre' },
])('$behavior (EV9.2)', ({ qty, x, at }) => {
  const accessory = { ...newAccessory([], 'hook'), name: 'Hook',
    size: { width: 2, height: 4, depth: 3 }, depthAnchor: { at, offset: 0 } };
  const effective = { ...settings, accessories: [accessory] };
  const subject = syncRoom(room({ walls: [wall({ runs: [run({ width: 31.5, autoCount: false, ends,
    items: [{ ...fixed('cabinet', 31.5),
      interior: { accessories: [{ accessoryId: 'hook', qty, fromBottom: 20 }] } }],
  })] })] }), effective);
  const w = subject.walls[0];
  const r = resolveWall(subject, w).runs[0];
  const section = wallInteriorData(subject, w, 'front', effective).interiors.get('cabinet').sections[0];
  expect(section.width).toBe(30);
  const pieces = cutCabinetPieces(subject, w, 'front', r, ['cabinet'], section.x + x, true, effective)
    .filter(({ piece }) => piece === 'accessory');
  // EV9.1 also shows the third hook beyond the cut; only the middle hook is cut.
  const cut = pieces.filter(({ beyond }) => !beyond);
  expect(cut).toHaveLength(1);
  expect(cut[0]).toMatchObject({ z: section.z + 18, height: 4 });
  const front = r.depth;
  const depths = [front - cut[0].front, front - cut[0].back];
  expect(depths).toEqual(at === 'centre' ? [(section.depth - 3) / 2, (section.depth + 3) / 2] : [0, 3]);
  expect(pieces.filter(({ beyond }) => beyond)).toHaveLength(qty === 3 ? 1 : 0);
});
