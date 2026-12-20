import { expect, it } from 'vitest';
import { fixed, opening, room, run, wall } from '../../../test/builders.js';
import { CABINET_TYPE_IDS, DEFAULT_SETTINGS } from '../constants.js';
import { syncRoom } from '../room.js';
import { sectionDrawing } from '../sectionDrawing.js';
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
      side: cut.wallSide ?? 'front', dimensions: [], marks: [], partNumbers: [], doorDetails: [],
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
