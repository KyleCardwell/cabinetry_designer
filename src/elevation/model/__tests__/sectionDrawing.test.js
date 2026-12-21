import { expect, it } from 'vitest';
import { auto, fixed, opening, room, run, wall } from '../../../test/builders.js';
import { newAccessory } from '../accessories.js';
import { findLeaf } from '../cellTree.js';
import { CABINET_TYPE_IDS, DEFAULT_SETTINGS } from '../constants.js';
import { FACE_PRESETS } from '../facePresets.js';
import { rectangle } from '../libraryShapes.js';
import { CABINET_STYLE_IDS } from '../styles.js';
import { syncRoom } from '../room.js';
import { sectionDrawing, sectionPayload } from '../sectionDrawing.js';
import { S, legShape } from './fixtures/legs.js';
import { handFixtureShapes } from './handFixtureShapes.js';
import { sectionHost, sectionNumbers } from '../sections.js';
import { roomPartList } from '../partList.js';
import { toDrawingPayload } from '../drawingPayload.js';
import { elevationMarkers } from '../../plan/elevationMarkers.js';
import { sectionMarkerPlacement } from '../planMarkerPlacement.js';
import { dot, subtract } from '../geometry.js';
import { wallSideFrame } from '../wallSides.js';

const settings = { ...DEFAULT_SETTINGS, runFlex: 0 };
const ends = { left: { type: 'none' }, right: { type: 'none' } };
const base = run({ id: 'base', width: 72, ends, autoCount: false,
  items: [fixed('b1', 24), fixed('b2', 48)] });
const upper = run({ id: 'upper', cabinetTypeId: CABINET_TYPE_IDS.UPPER,
  width: 60, z: 54, height: 30, depth: 12, ends, autoCount: false, items: [fixed('u1', 60)] });
const source = syncRoom(room({ walls: [wall({ thickness: 4.5, height: 96, runs: [base, upper] })] }), settings);
const section = { id: 'cut', wallId: 'wall-1', from: 'left', value: 12, look: 'right' };
const part = (drawing, name) => drawing.parts.find(({ id }) => id === `section:cut:${name}`);
const rect = ({ x, z, width, height }) => [x, x + width, z, z + height];

it.each([
  { behavior: 'exports a shaped accessory as side loops on a transparent part', shaped: true,
    expected: [9.5, 27.5, 24.75, 34.75] },
  { behavior: 'exports a plain accessory as a transparent rectangle', shaped: false,
    expected: [10.5, 28.5, 19.75, 29.75] },
])('$behavior (EV9.1)', ({ shaped, expected }) => {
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
  const cut = { ...section, value: 36 };
  const drawing = sectionDrawing(synced, cut, effective);
  const payload = sectionPayload(synced, cut, 1, effective);
  for (const output of [drawing, payload]) {
    const accessories = output.parts.filter(({ kind }) => kind === 'accessory');
    expect(accessories).toHaveLength(1);
    const [item] = accessories;
    expect(item).toMatchObject({ id: 'section:cut:base:b2:accessory', opaque: false });
    expect(item).not.toHaveProperty('numberKey');
    expect(rect(item)).toEqual(expected);
    const shapes = (output.shapes ?? []).filter(({ kind }) => kind === 'accessory');
    if (shaped) {
      expect(item.openEdges).toEqual(['left', 'right', 'top', 'bottom']);
      expect(shapes).toEqual([{ partId: item.id, kind: 'accessory', depth: 0, loops: [
        { closed: true, points: [[27.5, 24.75, 0], [9.5, 24.75, 0], [9.5, 34.75, 0], [27.5, 34.75, 0]] },
      ] }]);
    } else {
      expect(item).not.toHaveProperty('openEdges');
      expect(shapes).toEqual([]);
    }
  }
});

const openBase = run({ id: 'base', x: 48, width: 36,
  ends: { left: { type: 'end_panel' }, right: ends.right },
  autoCount: false, items: [fixed('base-cabinet', 36)] });
const openTall = run({ id: 'tall', cabinetTypeId: CABINET_TYPE_IDS.TALL,
  x: 108, width: 36, z: 4, height: 80, depth: 24, ends,
  autoCount: false, items: [fixed('tall-cabinet', 36)] });

it.each([
  { behavior: 'numbers the seen end panel', cutUpper: false, expected: [
    { key: 'base:left', text: '1', x: 16.9375, z: 19.25, width: 6, height: 4.5, leader: null },
  ] },
  { behavior: 'omits part numbers when an upper cuts the section', cutUpper: true, expected: [] },
])('$behavior (EV6.1)', ({ cutUpper, expected }) => {
  const cut = { ...section, value: 24 };
  const subject = syncRoom(room({ walls: [wall({ thickness: 4.5, height: 96,
    runs: [openBase, openTall, ...(cutUpper ? [upper] : [])],
  })], sections: [cut] }), settings);
  const drawing = sectionDrawing(subject, cut, settings);
  if (cutUpper) expect(drawing.parts.every((part) => part.numberKey === undefined)).toBe(true);
  else expect(part(drawing, 'base:end_panel').numberKey).toBe('base:left');
  expect(sectionPayload(subject, cut, 1, settings).partNumbers).toEqual(expected);
  expect(roomPartList(subject, settings).sections[0].partNumbers).toEqual(expected);
});

it.each([
  { behavior: 'sees a panel and the tall farther along', value: 24, look: 'right', seen: true },
  { behavior: 'sees a plain side looking left', value: 96, look: 'left', plain: true },
  { behavior: 'shows only the wall looking away', value: 24, look: 'left', empty: true },
  { behavior: 'sees the end past its countertop overhang', value: 47.5, look: 'right', seen: true },
  { behavior: 'cuts the overhang looking away', value: 47.5, look: 'left', overhang: true },
  { behavior: 'hides uncut runs behind a full-height wall', value: 24, look: 'right', seen: true, back: true },
])('$behavior (EV6.1)', ({ value, look, seen, plain, empty, overhang, back }) => {
  const subject = syncRoom(room({ walls: [wall({ thickness: 4.5, height: 96, runs: [
    openBase, openTall,
    ...(back ? [run({ id: 'back', width: 72, depth: 12, wallSide: 'back', ends,
      autoCount: false, items: [fixed('back-cabinet', 72)] })] : []),
  ] })] }), settings);
  const drawing = sectionDrawing(subject, { ...section, value, look }, settings);
  if (seen) expect(drawing.parts.every((part) => !Object.hasOwn(part, 'beyond'))).toBe(true);
  expect(drawing.sides.top).toBe(true);
  expect(drawing.length).toBe(empty ? 7.5 : 33.125);
  const tops = drawing.parts.filter(({ kind }) => kind === 'countertop');
  if (seen) {
    expect(drawing.wallPlane).toBe(4.5);
    expect(rect(part(drawing, 'wall:wing_wall'))).toEqual([0, 4.5, 0, 96]);
    expect(part(drawing, 'wall:wing_wall').front).toBe(0);
    expect(rect(part(drawing, 'base:end_panel'))).toEqual([4.5, 29.375, 4, 34.5]);
    expect(part(drawing, 'base:end_panel')).toMatchObject({ front: -(48 - value), back: -(48.8125 - value) });
    expect(part(drawing, 'base:box').front).toBe(-(48.8125 - value));
    expect(tops).toHaveLength(1);
    expect(rect(tops[0])).toEqual([4.5, 30.125, 34.5, 36]);
    expect(tops[0].front).toBe(-(48 - value));
    expect(tops[0].opaque).not.toBe(false);
    expect(rect(part(drawing, 'tall:box'))).toEqual([4.5, 28.5, 4, 84]);
    expect(part(drawing, 'tall:box').front).toBe(-(108 - value));
    expect(drawing.doorDetails).toHaveLength(1);
    expect(drawing.doorDetails[0].openings).toEqual([expect.objectContaining({
      x: 7.5, z: 7, width: 18.875, height: 24.5,
    })]);
  } else if (plain) {
    expect(drawing.wallPlane).toBe(28.625);
    expect(rect(part(drawing, 'base:box'))).toEqual([4.625, 28.625, 4, 34.5]);
    const faces = part(drawing, 'base:faces');
    expect([faces.x, faces.x + faces.width]).toEqual([3.75, 4.5625]);
    expect([part(drawing, 'base:box').front, faces.front]).toEqual([-12, -12]);
    expect(tops).toHaveLength(1);
    expect(rect(tops[0])).toEqual([3, 28.625, 34.5, 36]);
    expect(part(drawing, 'tall:box')).toBeUndefined();
  } else {
    expect(new Set(drawing.parts.map(({ runId }) => runId).filter(Boolean)))
      .toEqual(new Set(overhang ? ['base'] : []));
    expect(tops).toHaveLength(overhang ? 1 : 0);
    if (overhang) {
      expect(tops[0]).toMatchObject({ front: 0, back: 0, opaque: false });
      expect(drawing.parts).toHaveLength(2);
    }
    if (empty) expect(drawing.parts.map(({ kind }) => kind)).toEqual(['wing_wall']);
  }
});

it.each([
  { behavior: 'draws run ends beyond a cut upper', look: 'right', length: 33.125 },
  { behavior: 'looks away from run ends when an upper is cut', look: 'left', length: 20.375 },
])('$behavior (EV8)', ({ look, length }) => {
  const subject = syncRoom(room({ walls: [wall({ thickness: 4.5, height: 96,
    runs: [openBase, openTall, upper],
  })] }), settings);
  const cut = { ...section, value: 24, look };
  const drawing = sectionDrawing(subject, cut, settings);
  const payload = sectionPayload(subject, cut, 1, settings);
  expect(drawing.length).toBe(length);
  expect(payload.partNumbers).toEqual([]);
  expect(drawing.parts.filter(({ runId }) => runId === 'upper')
    .every((part) => !Object.hasOwn(part, 'beyond'))).toBe(true);
  expect(payload.parts.filter(({ runId }) => runId === 'upper')
    .every((part) => !Object.hasOwn(part, 'beyond'))).toBe(true);
  if (look === 'left') {
    expect(drawing.parts.every((part) => !Object.hasOwn(part, 'beyond'))).toBe(true);
    expect(drawing.faces.front.beyond).toEqual([]);
    return;
  }
  const panel = part(drawing, 'base:end_panel');
  expect(rect(panel)).toEqual([4.5, 29.375, 4, 34.5]);
  expect(panel).toMatchObject({ back: -24.8125, front: -24, beyond: true });
  expect(rect(part(drawing, 'tall:box'))).toEqual([4.5, 28.5, 4, 84]);
  expect(part(drawing, 'tall:box')).toMatchObject({ front: -84, beyond: true });
  const tops = drawing.parts.filter(({ kind }) => kind === 'countertop');
  expect(tops).toHaveLength(1);
  expect(rect(tops[0])).toEqual([4.5, 30.125, 34.5, 36]);
  expect(tops[0]).toMatchObject({ front: -24, beyond: true });
  expect(drawing.doorDetails).toHaveLength(1);
  expect(drawing.doorDetails[0].partId).toBe(panel.id);
  expect(drawing.faces.front.seen).toEqual([]);
  expect(drawing.faces.front.beyond.map(({ run }) => run.id)).toEqual(['base', 'tall']);
  expect(drawing.faces.front.cut.flatMap(({ parts }) => parts).every((part) => !part.beyond)).toBe(true);
  for (const p of drawing.parts.filter(({ beyond }) => beyond)) {
    expect(p).not.toHaveProperty('panelOf');
    expect(p).not.toHaveProperty('numberKey');
  }
  for (const name of ['base:end_panel', 'tall:box']) {
    expect(part(payload, name)).toMatchObject({ beyond: true });
    expect(part(payload, name)).not.toHaveProperty('panelOf');
    expect(part(payload, name)).not.toHaveProperty('numberKey');
  }
});

it.each([
  { behavior: 'hides run ends beyond a cut upper when switched off', value: 24, length: 20.375 },
  { behavior: 'hides the side below a raised inset deck when beyond is switched off',
    value: 12, inset: true, length: 33.0625 },
])('$behavior (EV8)', ({ value, inset, length }) => {
  const subject = syncRoom(room({ ...(inset ? { style: { cabinetStyleId: CABINET_STYLE_IDS.INSET } } : {}),
    walls: [wall({ thickness: 4.5, height: 96, runs: [
      inset ? run({ ...base, items: [{ ...fixed('b1', 24),
        face: structuredClone(FACE_PRESETS.find(({ key }) => key === 'df_d').face) }, fixed('b2', 48)] }) : openBase,
      openTall, upper,
    ] })] }), settings);
  const cut = { ...section, value, beyond: false };
  const drawing = sectionDrawing(subject, cut, settings);
  const payload = sectionPayload(subject, cut, 1, settings);
  expect(drawing.length).toBe(length);
  expect(drawing.parts.every((part) => !Object.hasOwn(part, 'beyond'))).toBe(true);
  expect(payload.parts.every((part) => !Object.hasOwn(part, 'beyond'))).toBe(true);
  expect(drawing.parts.some(({ id }) => id.includes('side_beyond'))).toBe(false);
  expect(drawing.faces.front.beyond).toEqual([]);
  expect(drawing.faces.back.beyond).toEqual([]);
  expect(new Set(drawing.parts.map(({ runId }) => runId).filter(Boolean)))
    .toEqual(new Set(inset ? ['base', 'upper'] : ['upper']));
});

it.each([
  { behavior: 'sees the far panel of a cut run looking left', look: 'left',
    name: 'base:beyond:end_panel', expected: [3.75, 28.625, 4, 34.5], back: -12, front: -11.1875 },
  { behavior: 'sees only the tall beyond a single cut cabinet looking right', look: 'right',
    name: 'tall:box', expected: [4.5, 28.5, 4, 84], front: -48 },
])('$behavior (EV8)', ({ look, name, expected, back, front }) => {
  const subject = syncRoom(room({ walls: [wall({ thickness: 4.5, height: 96,
    runs: [openBase, openTall],
  })] }), settings);
  const cut = { ...section, value: 60, look };
  const drawing = sectionDrawing(subject, cut, settings);
  const beyond = drawing.parts.filter(({ beyond }) => beyond);
  expect(drawing.length).toBe(33.125);
  expect(rect(part(drawing, name))).toEqual(expected);
  expect(part(drawing, name)).toMatchObject({ front, beyond: true, ...(back === undefined ? {} : { back }) });
  // The far panel is seen from inside the cabinet: no stiles or rails (EV8.1).
  expect(drawing.doorDetails).toEqual([]);
  if (look === 'left') expect(beyond).toHaveLength(1);
  else expect(beyond.every(({ runId }) => runId === 'tall')).toBe(true);
  expect(drawing.faces.front.cut.flatMap(({ parts }) => parts).every(({ beyond }) => !beyond)).toBe(true);
  const payload = sectionPayload(subject, cut, 1, settings);
  expect(payload.partNumbers).toEqual([]);
  for (const p of payload.parts.filter(({ beyond }) => beyond)) {
    expect(p).not.toHaveProperty('panelOf');
    expect(p).not.toHaveProperty('numberKey');
  }
});

it.each([
  { behavior: 'draws only the far legs and leg panels of a cut run', value: 48, fixtures: false },
  { behavior: 'draws fixtures wholly ahead within the cut cabinet', value: 36, fixtures: true },
  { behavior: 'omits fixtures that cross the cut line', value: 48, fixtures: true },
])('$behavior (EV8)', ({ value, fixtures }) => {
  const shapes = [legShape(), ...handFixtureShapes()];
  const options = { ...settings, shapes };
  const subject = syncRoom(room({ walls: [wall({ thickness: 4.5, height: 96, runs: [
    run({ id: 'base', x: 30, width: 36, ends, autoCount: false,
      items: [{ ...(fixtures ? auto('b1') : fixed('b1', 36)),
        ...(fixtures ? { purpose: 'sink', sink: { shape: 'rectangle', width: 20, depth: 16,
          radius: 2, mount: 'vessel', height: 5,
          faucet: { shapeId: shapes.find(({ name }) => name === 'Bath faucet').id, mount: 'deck' } } } : {}),
      }], endLegs: { left: { legs: 'both', front: S, back: S, fit: 'between' },
        right: { legs: 'both', front: S, back: S, fit: 'between' } } }),
  ] })] }), options);
  const cut = { ...section, value };
  const drawing = sectionDrawing(subject, cut, options);
  const legs = drawing.parts.filter(({ kind }) => kind === 'leg');
  expect(legs).toHaveLength(2);
  expect(legs.every(({ id, beyond, front }) => beyond && front < 0 && id.includes(':right-'))).toBe(true);
  const panels = drawing.parts.filter(({ kind }) => kind === 'end_panel');
  expect(panels).toHaveLength(1);
  expect(panels[0]).toMatchObject({ beyond: true, front: expect.any(Number) });
  expect(panels[0].front).toBeLessThan(0);
  const plumbing = drawing.parts.filter(({ kind }) => kind === 'fixture');
  expect(plumbing).toHaveLength(fixtures && value === 36 ? 2 : 0);
  expect(plumbing.every(({ beyond, front }) => beyond && front < 0)).toBe(true);
  expect(drawing.shapes.map(({ partId }) => partId)).toEqual([...legs, ...plumbing].map(({ id }) => id));
  const payload = sectionPayload(subject, cut, 1, options);
  expect(payload.partNumbers).toEqual([]);
  expect(payload.shapes).toEqual(drawing.shapes);
  expect(payload.parts.filter(({ beyond }) => beyond).every((p) => !Object.hasOwn(p, 'numberKey'))).toBe(true);
});

it.each([
  { behavior: 'joins the two seen island countertops', island: true },
  { behavior: 'sees the next tall cabinet across an opening', gap: true },
  { behavior: 'draws legs and leg panels beyond the line', legs: true },
])('$behavior (EV6.1)', ({ island, gap, legs }) => {
  const options = legs ? { ...settings, shapes: [legShape()] } : settings;
  const subject = syncRoom(room({ walls: [wall({
    x2: island ? 120 : 144, thickness: island ? 0 : 4.5, height: island ? 34.5 : 96,
    runs: island ? [
      run({ id: 'base', x: 48, width: 72, depth: 24, ends: openBase.ends,
        autoCount: false, items: [fixed('front-cabinet', 72)] }),
      run({ id: 'back', x: 0, width: 72, depth: 12, wallSide: 'back', ends,
        autoCount: false, items: [fixed('back-cabinet', 72)] }),
    ] : gap ? [
      run({ id: 'tall', cabinetTypeId: CABINET_TYPE_IDS.TALL, x: 0, width: 72,
        z: 4, height: 80, depth: 24, ends, autoCount: false,
        items: [{ ...fixed('t1', 24), insideEnds: { right: 'none' } },
          { id: 'open', kind: 'void', width: 24 },
          { ...fixed('t2', 24), insideEnds: { left: 'none' } }] }),
    ] : [
      run({ id: 'base', x: 30, width: 36, ends, autoCount: false, items: [fixed('b1', 36)],
        endLegs: { left: { legs: 'both', front: S, back: S, fit: 'between' },
          right: { legs: 'both', front: S, back: S, fit: 'between' } } }),
    ],
  })] }), options);
  const drawing = sectionDrawing(subject, { ...section, value: island ? 24 : gap ? 36 : 12 }, options);
  if (island) {
    expect(drawing).toMatchObject({ length: 45.25, wallPlane: 16.625, sides: { top: false } });
    expect(drawing.parts.some(({ kind }) => kind === 'wing_wall')).toBe(false);
    const panel = part(drawing, 'base:end_panel');
    expect([panel.x, panel.x + panel.width, panel.front]).toEqual([16.625, 41.5, -24]);
    const box = part(drawing, 'back:box');
    expect([box.x, box.x + box.width, box.front]).toEqual([4.625, 16.625, -24]);
    const tops = drawing.parts.filter(({ kind }) => kind === 'countertop');
    expect(tops).toHaveLength(1);
    expect([tops[0].x, tops[0].x + tops[0].width, tops[0].front]).toEqual([3, 42.25, -24]);
  } else if (gap) {
    expect(drawing.length).toBe(32.375);
    expect(rect(part(drawing, 'tall:box'))).toEqual([4.5, 28.5, 4, 84]);
    expect(part(drawing, 'tall:box')).toMatchObject({ front: -12, back: -36 });
    const toe = part(drawing, 'tall:toe_kick');
    expect([toe.x, toe.x + toe.width]).toEqual([4.5, 26.375]);
    expect(toe.opaque).not.toBe(false);
  } else if (legs) {
    expect(drawing.parts).toEqual(expect.arrayContaining([
      expect.objectContaining({ kind: 'leg', x: 25.875, width: 3.5, front: -18 }),
      expect.objectContaining({ kind: 'end_panel', x: 8, width: 17.875, front: -18.25 }),
    ]));
    expect(drawing.shapes.filter(({ kind }) => kind === 'leg')).toHaveLength(4);
  }
});

it('sends seen shapes and door details with only payload part fields (EV6.1)', () => {
  const options = { ...settings, shapes: [legShape()] };
  const subject = syncRoom(room({ walls: [wall({ thickness: 4.5, height: 96,
    recesses: [
      { id: 'near', kind: 'projection', offsetFrom: 'left', offset: 18, width: 12,
        bottom: 0, height: 48, depth: 6 },
      { id: 'far', kind: 'projection', offsetFrom: 'left', offset: 60, width: 12,
        bottom: 0, height: 48, depth: 6 },
      { id: 'behind', kind: 'projection', offsetFrom: 'left', offset: 0, width: 12,
        bottom: 0, height: 48, depth: 6 },
    ],
    soffits: [{ id: 'soffit', x: 60, width: 12, depth: 36, bottom: 90, molding: 'none' }],
    runs: [openBase,
    run({ id: 'legs', x: 90, width: 36, ends, autoCount: false, items: [fixed('b1', 36)],
      endLegs: { left: { legs: 'both', front: S, back: S, fit: 'between' } } }),
  ] })] }), options);
  const cut = { ...section, value: 24 };
  const drawing = sectionDrawing(subject, cut, options);
  const payload = sectionPayload(subject, cut, 1, options);
  expect(part(drawing, 'front:near')).toMatchObject({ front: 0, back: 0 });
  expect(part(drawing, 'front:far')).toMatchObject({ front: -36, back: -48 });
  expect(part(drawing, 'front:soffit')).toMatchObject({ front: -36, back: -48 });
  expect(part(drawing, 'front:behind')).toBeUndefined();
  expect(drawing.length).toBe(43.5);
  expect(payload.shapes.length).toBeGreaterThan(0);
  expect(payload.shapes).toEqual(drawing.shapes);
  expect(payload.doorDetails.length).toBeGreaterThan(0);
  expect(payload.doorDetails).toEqual(drawing.doorDetails);
  for (const p of payload.parts) {
    expect(p).not.toHaveProperty('panelOf');
    expect(p).not.toHaveProperty('numberKey');
    expect(p).not.toHaveProperty('doorDetail');
  }
});

it.each([
  { look: 'right', plane: 4.5, wall: [0, 4.5, 0, 96], shelf: [5.5, 28.375, 16.15625, 16.90625],
    drawer: [28.5625, 29.375, 28.375, 34.25], top: [4.5, 30.125, 34.5, 36] },
  { look: 'left', plane: 28.625, wall: [28.625, 33.125, 0, 96], shelf: [4.75, 27.625, 16.15625, 16.90625],
    drawer: [3.75, 4.5625, 28.375, 34.25], top: [3, 28.625, 34.5, 36] },
  { look: 'right', inset: true, plane: 4.5, wall: [0, 4.5, 0, 96], top: [4.5, 30.0625, 34.5, 36] },
])('draws cabinet material looking $look with inset $inset (EV7)', ({ look, inset, plane, wall: wallRect,
  shelf, drawer, top }) => {
  const subject = syncRoom(room({ ...(inset ? { style: { cabinetStyleId: CABINET_STYLE_IDS.INSET } } : {}),
    walls: [wall({ thickness: 4.5, height: 96, runs: [
      run({ ...base, items: [{ ...fixed('b1', 24),
        face: structuredClone(FACE_PRESETS.find(({ key }) => key === 'df_d').face) }, fixed('b2', 48)] }), upper,
      run({ id: 'tall', cabinetTypeId: CABINET_TYPE_IDS.TALL, x: 96, width: 24, z: 4, height: 80,
        depth: 24, ends, autoCount: false, items: [{ ...fixed('t1', 24),
          face: structuredClone(FACE_PRESETS.find(({ key }) => key === '2d').face) }] }),
    ] })] }), settings);
  const cut = { ...section, look };
  const drawing = sectionDrawing(subject, cut, settings);
  expect(drawing).toMatchObject({ key: 'section:cut', length: inset ? 33.0625 : 33.125,
    height: 96, wallPlane: plane, shapes: [], doorDetails: [], sides: { left: false, right: false, top: true } });
  expect(rect(part(drawing, 'wall:wing_wall'))).toEqual(wallRect);
  expect(part(drawing, 'wall:wing_wall')).not.toHaveProperty('outline');
  expect(rect(part(drawing, 'base:countertop'))).toEqual(top);
  const cutParts = drawing.parts.filter(({ id, runId }) => runId !== 'tall' && !id.includes(':beyond:'));
  const material = cutParts.filter(({ kind }) => ['profile', 'frame', 'face', 'shelf'].includes(kind));
  expect(material).toHaveLength(inset ? 17 : 12);
  expect(material.filter(({ runId }) => runId === 'base')).toHaveLength(inset ? 10 : 7);
  expect(material.every(({ opaque }) => opaque !== false)).toBe(true);
  if (inset) {
    const beyond = part(drawing, 'base:b1:side_beyond');
    expect(beyond).toMatchObject({ kind: 'profile', beyond: true });
    expect(rect(beyond)).toEqual([4.5, 28.5, 4, 4.75]);
    expect(material.filter(({ kind, runId }) => kind === 'frame' && runId === 'base').map(rect)).toEqual([
      [28.5, 29.3125, 4, 5.5], [28.5, 29.3125, 26.5, 28], [28.5, 29.3125, 33, 34.5],
    ]);
    expect(material.filter(({ kind, runId }) => kind === 'frame' && runId === 'upper').map(rect)).toEqual([
      [16.5, 17.3125, 53.25, 54.75], [16.5, 17.3125, 82.5, 84],
    ]);
  } else {
    const box = part(drawing, 'base:b1:drawer_box');
    expect(box).toMatchObject({ kind: 'profile', z: 28.875 });
    expect(rect(box)).toEqual(look === 'right'
      ? [7.5625, 28.5625, 28.875, 33.125] : [4.5625, 25.5625, 28.875, 33.125]);
    expect(box).not.toHaveProperty('numberKey');
    if (look === 'right') {
      const beside = { ...cut, value: 0.875 };
      expect(part(sectionDrawing(subject, beside, settings), 'base:b1:drawer_box'))
        .toMatchObject({ kind: 'profile', beyond: true });
      const hidden = { ...beside, beyond: false };
      expect(part(sectionDrawing(subject, hidden, settings), 'base:b1:drawer_box')).toBeUndefined();
      expect(part(sectionPayload(subject, hidden, 1, settings), 'base:b1:drawer_box')).toBeUndefined();
    }
    expect(rect(part(drawing, 'base:b1:shelf'))).toEqual(shelf);
    expect(part(drawing, 'base:b1:shelf').kind).toBe('shelf');
    expect(rect(part(drawing, 'base:b1:face'))).toEqual(drawer);
    expect(part(drawing, 'base:b1:face').kind).toBe('face');
    expect(rect(part(drawing, 'base:b1:face:2')).slice(2)).toEqual([4.125, 28.25]);
    expect(cutParts.some(({ x, width }) => x === 4.5 && x + width === 29.375)).toBe(false);
  }
  expect(cutParts).toHaveLength(material.length + 3);
  for (const p of cutParts) {
    expect([p.back, p.front]).toEqual([0, 0]);
    if (p.runId && !material.includes(p)) expect(p.opaque).toBe(false);
  }
  const payload = sectionPayload(subject, cut, 1, settings);
  expect(payload.parts).toEqual(drawing.parts);
  expect(payload.dimensions.filter(({ row }) => row === 'lower.outer')
    .map(({ start, end }) => end - start)).toEqual([top[1] - top[0]]);
  if (inset) expect(part(payload, 'base:b1:side_beyond')).toMatchObject({ beyond: true });
  if (look === 'right') {
    const box = part(drawing, 'base:beyond:b2:box');
    expect(rect(box)).toEqual([4.5, 28.5, 4, 34.5]);
    expect(box).toMatchObject({ front: inset ? -12.75 : -12, beyond: true });
    expect(part(drawing, 'tall:box')).toMatchObject({ front: -84, beyond: true });
    expect(drawing.parts.filter(({ runId, beyond }) => runId === 'upper' && beyond)).toEqual([]);
    expect(drawing.faces.front.beyond.filter(({ run }) => run.id === 'base')).toHaveLength(1);
    expect(part(payload, 'base:beyond:b2:box')).toMatchObject({ beyond: true });
  }
});

it.each([
  { behavior: 'includes the upper at its right edge when looking left', value: 60, look: 'left', upper: true },
  { behavior: 'excludes the upper at its right edge when looking right', value: 60, look: 'right', upper: false },
  { behavior: 'cuts the countertop but leaves out the box, faces and toe kick in an open space',
    value: 36, look: 'right', open: true, upper: true },
])('$behavior (EV6)', ({ value, look, open, upper: hasUpper }) => {
  const subject = open ? syncRoom(room({ walls: [wall({ thickness: 4.5, height: 96, runs: [
    run({ id: 'base', width: 72, ends, autoCount: false,
      items: [fixed('b1', 24), { id: 'open', kind: 'void', width: 24 }, fixed('b2', 24)] }), upper,
  ] })] }), settings) : source;
  const drawing = sectionDrawing(subject, { ...section, value, look }, settings);
  expect(drawing.parts.some(({ runId }) => runId === 'upper')).toBe(hasUpper);
  if (open) {
    expect(part(drawing, 'base:box')).toBeUndefined();
    expect(part(drawing, 'base:faces')).toBeUndefined();
    expect(part(drawing, 'base:toe_kick')).toBeUndefined();
    expect(part(drawing, 'base:countertop')).toBeDefined();
  }
});

it.each([
  { behavior: 'splits the wall above and below a window jamb', window: true },
  { behavior: 'moves both wall faces behind a deep recess and outlines its head', recess: true },
])('$behavior (EV6)', ({ window, recess }) => {
  const subject = syncRoom(room({ walls: [wall({ thickness: 4.5, height: 96,
    runs: recess ? [] : [base, upper],
    openings: window ? [opening({ kind: 'window', offset: 6, width: 24, sillZ: 42, height: 36 })] : [],
    ...(recess ? { recesses: [{ id: 'recess', kind: 'recess', offsetFrom: 'left', offset: 0,
      width: 24, bottom: 0, height: 84, depth: 8 }] } : {}),
  })] }), settings);
  const drawing = sectionDrawing(subject, section, settings);
  const walls = drawing.parts.filter(({ kind }) => kind === 'wing_wall');
  if (window) {
    expect(walls.map(rect)).toEqual([[0, 4.5, 0, 42], [0, 4.5, 78, 96]]);
  } else {
    expect(walls).toHaveLength(1);
    const depth = walls[0].outline.map(([x, z]) => [x - drawing.wallPlane, z]);
    expect(depth).toEqual(expect.arrayContaining([[-8, 0], [-8, 84], [0, 84], [0, 96], [-12.5, 0]]));
    expect(depth.filter(([, z]) => z === 0).map(([d]) => d).sort((a, b) => a - b)).toEqual([-12.5, -8]);
  }
});

it('joins equal-height island countertops across both faces (EV6)', () => {
  const subject = syncRoom(room({ walls: [wall({ x2: 72, thickness: 0, height: 34.5, runs: [
    run({ id: 'base', width: 72, depth: 24, ends, autoCount: false, items: [fixed('front', 72)] }),
    run({ id: 'back', width: 72, depth: 12, wallSide: 'back', ends,
      autoCount: false, items: [fixed('back', 72)] }),
  ] })] }), settings);
  const drawing = sectionDrawing(subject, { ...section, value: 36 }, settings);
  expect(drawing).toMatchObject({ length: 45.25, wallPlane: 16.625,
    sides: { left: false, right: false, top: false } });
  expect(drawing.parts.filter(({ kind }) => kind === 'wing_wall')).toEqual([]);
  expect(drawing.parts.filter(({ kind }) => kind === 'countertop').map(rect)).toEqual([[3, 42.25, 34.5, 36]]);
  expect(rect(part(drawing, 'base:front:top'))).toEqual([16.625, 40.625, 33.75, 34.5]);
  expect(rect(part(drawing, 'back:back:top'))).toEqual([4.625, 16.625, 33.75, 34.5]);
});

it.each([
  { behavior: 'numbers cuts left to right',
    subject: { ...source, sections: [{ ...section, id: 'late', value: 60 }, section] },
    numbers: [['cut', 1], ['late', 2]], titles: ['Elevation A', 'Section 1', 'Section 2'],
    hosts: ['wall-1', 'wall-1'] },
  { behavior: 'puts cuts after the right side view',
    subject: syncRoom(room({ walls: [wall({ thickness: 4.5, height: 96, runs: [
      run({ ...base, items: [fixed('b1', 24), fixed('b2', 48)],
        ends: { left: ends.left, right: { type: 'end_panel' } } }), upper,
    ] })], sections: [section] }), settings),
    numbers: [['cut', 1]], titles: ['Elevation A', 'Side View A1', 'Section 1'], hosts: ['wall-1'] },
  { behavior: 'numbers cuts by their elevations before their list order',
    subject: syncRoom(room({ wallOrder: ['X', 'Y'], walls: [
      wall({ id: 'X', runs: [run({ ...base, id: 'x', items: [fixed('x1', 72)] })] }),
      wall({ id: 'Y', y1: 200, y2: 200, runs: [run({ ...base, id: 'y', items: [fixed('y1', 72)] })] }),
    ], sections: [{ ...section, id: 'y-cut', wallId: 'Y' }, { ...section, wallId: 'X' }] }), settings),
    numbers: [['cut', 1], ['y-cut', 2]], titles: ['Elevation A', 'Section 1', 'Elevation B', 'Section 2'],
    hosts: ['X', 'Y'] },
  { behavior: 'sorts combined faces before position and mirrors the unlettered face',
    subject: syncRoom(room({ wallOrder: ['X', 'Y'], walls: [
      wall({ id: 'X', runs: [run({ ...base, id: 'x', items: [fixed('x1', 72)] })] }),
      wall({ id: 'Y', y1: 200, y2: 200, runs: [run({ ...base, id: 'y', items: [fixed('y1', 72)] })] }),
    ], combinedElevations: [{ id: 'xy', on: true, faces: ['X', 'Y'] }], sections: [
      { ...section, id: 'y-cut', wallId: 'Y', value: 1 },
      { ...section, id: 'back', wallId: 'X', wallSide: 'back', value: 132 },
      { ...section, wallId: 'X' },
    ] }), settings),
    numbers: [['back', 1], ['cut', 2], ['y-cut', 3]],
    titles: ['Elevation A', 'Section 1', 'Section 2', 'Section 3'], hosts: ['X', 'X', 'X'] },
  { behavior: 'draws unhosted cuts last',
    subject: syncRoom(room({ walls: [source.walls[0], wall({ id: 'empty', y1: 200, y2: 200 })],
      sections: [{ ...section, id: 'orphan', wallId: 'empty', value: 1 }, section] }), settings),
    numbers: [['cut', 1], ['orphan', 2]], titles: ['Elevation A', 'Section 1', 'Section 2'],
    hosts: ['wall-1', null] },
])('$behavior (EV6)', ({ subject, numbers, titles, hosts }) => {
  expect([...sectionNumbers(subject)]).toEqual(numbers);
  const payload = toDrawingPayload(subject, settings);
  expect(payload.elevations.map(({ title }) => title)).toEqual(titles);
  const list = roomPartList(subject, settings);
  expect(list.elevations.every(({ endView }) => !endView)).toBe(true);
  expect(list.sections.map(({ endView }) => endView.of ?? null)).toEqual(hosts);
  for (const [id, number] of numbers) {
    const cut = subject.sections.find((item) => item.id === id);
    const drawing = list.sections.find(({ key }) => key === `section:${id}`);
    expect(sectionHost(subject, cut)).toBe(drawing.endView.of ?? null);
    expect(drawing).toMatchObject({ letter: String(number), title: `Section ${number}`, wallId: cut.wallId,
      side: cut.wallSide ?? 'front', marks: [], partNumbers: [],
      endView: { section: true, left: false, right: false } });
    expect(drawing.wallLabel).toMatch(/^Wall \d/);
    if (sectionHost(subject, cut) === null) expect(drawing.endView).not.toHaveProperty('of');
  }
});

it.each([
  { look: 'right', direction: [1, 0] },
  { look: 'left', direction: [-1, 0] },
  { look: 'right', wallSide: 'back', value: 132, direction: [-1, 0] },
])('marks the cut position and looking direction $look on $wallSide in plan (EV6)', ({ look, direction, wallSide, value }) => {
  const subject = { ...source, sections: [{ ...section, look, ...(wallSide ? { wallSide, value } : {}) }] };
  const { plan } = toDrawingPayload(subject, settings);
  const mark = plan.marks.find(({ kind }) => kind === 'section');
  expect(mark).toMatchObject({ kind: 'section', text: '1', direction });
  expect(mark.at[0]).toBe(12);
  expect(mark.line.map(([x]) => x)).toEqual([12, 12]);
  const screen = elevationMarkers(subject, settings, 2).find(({ sectionId }) => sectionId === section.id);
  expect(screen.point.x).toBe(12);
  expect(screen.line.map(({ x }) => x)).toEqual([12, 12]);
  expect([-screen.direction.x + 0, -screen.direction.y + 0]).toEqual(direction);
});

it.each([
  { behavior: 'offers eight outward steps along the cut', barrier: null },
  { behavior: 'stops the outward search at another wall', barrier: 60 },
  { behavior: 'stops before a wall blocking the preferred circle position', barrier: 29 },
])('$behavior (EV6)', ({ barrier }) => {
  const subject = { ...source, walls: [...source.walls, ...(barrier === null ? [] : [
    wall({ id: 'barrier', y1: barrier, y2: barrier, thickness: 4.5 }),
  ])] };
  const frame = wallSideFrame(subject, subject.walls[0]);
  const placement = sectionMarkerPlacement(subject, section, settings, { clearance: 6, radius: 1 });
  const candidates = placement.positions({ outStep: 10 });
  if (barrier === null) expect(candidates).toHaveLength(9);
  for (const [i, candidate] of candidates.entries()) {
    expect(dot(subtract(candidate, frame.leftPoint), frame.r)).toBe(12);
    if (i) expect(dot(subtract(candidate, candidates[i - 1]), frame.n)).toBeCloseTo(10);
    if (barrier !== null) expect(candidate.y).toBeLessThan(barrier - 4.5);
  }
});
