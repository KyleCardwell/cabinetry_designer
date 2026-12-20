import { expect, it } from 'vitest';
import { fixed, opening, room, run, wall } from '../../../test/builders.js';
import { CABINET_TYPE_IDS, DEFAULT_SETTINGS } from '../constants.js';
import { syncRoom } from '../room.js';
import { sectionDrawing } from '../sectionDrawing.js';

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
  { look: 'right', plane: 4.5, wall: [0, 4.5, 0, 96], box: [4.5, 28.5, 4, 34.5],
    top: [4.5, 30.125, 34.5, 36] },
  { look: 'left', plane: 28.625, wall: [28.625, 33.125, 0, 96], box: [4.625, 28.625, 4, 34.5],
    top: [3, 28.625, 34.5, 36] },
])('draws the boxes and bands through both run heights looking $look (EV6)', ({ look, plane, wall, box, top }) => {
  const drawing = sectionDrawing(source, { ...section, look }, settings);
  expect(drawing).toMatchObject({ key: 'section:cut', length: 33.125, height: 96, wallPlane: plane,
    shapes: [], doorDetails: [], sides: { left: false, right: false, top: true } });
  expect(rect(part(drawing, 'wall:wing_wall'))).toEqual(wall);
  expect(part(drawing, 'wall:wing_wall')).not.toHaveProperty('outline');
  expect(rect(part(drawing, 'base:box'))).toEqual(box);
  expect(rect(part(drawing, 'base:countertop'))).toEqual(top);
  if (look === 'right') {
    expect(rect(part(drawing, 'base:faces'))).toEqual([28.5625, 29.375, 4.125, 34.25]);
    expect(rect(part(drawing, 'base:toe_kick'))).toEqual([4.5, 26.375, 0, 4]);
    expect(rect(part(drawing, 'upper:box'))).toEqual([4.5, 16.5, 54, 84]);
  }
  for (const p of drawing.parts) {
    expect([p.back, p.front]).toEqual([0, 0]);
    if (p.runId && p.kind !== 'profile') expect(p.opaque).toBe(false);
  }
  expect(part(drawing, 'base:box').kind).toBe('profile');
  expect(part(drawing, 'base:faces').kind).toBe('profile');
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
  expect(Boolean(part(drawing, 'upper:box'))).toBe(hasUpper);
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
  expect(rect(part(drawing, 'base:box'))).toEqual([16.625, 40.625, 4, 34.5]);
  expect(rect(part(drawing, 'back:box'))).toEqual([4.625, 16.625, 4, 34.5]);
});
