import { expect, it } from 'vitest';
import { auto, room, run, wall } from '../../../test/builders.js';
import { ASSEMBLY_REGION_KINDS, createAssemblyRun, fitAssemblyRun, isAssembly, regionBuiltBy, regionFinished } from '../assemblies.js';
import { DEFAULT_SETTINGS } from '../constants.js';
import { gridLeaves } from '../grid.js';
import { resolveProfile, resolveVertical } from '../profile.js';
import { cellPieces } from '../cells.js';
import { layoutRun } from '../faceLayouts.js';
import { runTop } from '../tops.js';
import { isRoom } from '../../store/documentValidation.js';
import elevationReducer, { createInitialElevationState, setCellKind, setRegionFields } from '../../store/elevationSlice.js';

it.each([
  ['builds the hood preset', 1],
  ['resolves hood regions below the crown', 2],
  ['follows the room crown line', 3],
  ['rounds the hood center to half an inch', 4],
  ['validates assembly kinds and picks', 5],
])('%s (AS1)', (_, caseId) => {
  const drawing = room({ profile: caseId === 3 ? { crownTop: 108 } : {} });
  const face = wall({ x2: 240 });
  drawing.walls = [face];
  drawing.wallOrder = [face.id];
  const hood = createAssemblyRun({ preset: 'hood', centerX: caseId === 4 ? 120.3 : 120 },
    { settings: DEFAULT_SETTINGS, room: drawing, wall: face });
  face.runs = [hood];
  const profile = resolveProfile(DEFAULT_SETTINGS, drawing, face);
  if (caseId === 1) {
    expect(isAssembly(hood)).toBe(true);
    expect(hood).toMatchObject({ cabinetTypeId: 2, assembly: { preset: 'hood' }, x: 96,
      width: 48, depth: 22, heightMode: 'auto', overrides: { upperClearance: 36 },
      autoCount: false, maxCabinetWidth: null, bottom: [],
      ends: { left: { type: 'none' }, right: { type: 'none' } } });
    expect(hood.grid.cols).toHaveLength(1);
    expect(hood.grid.cols[0]).toMatchObject({ size: null, sizeMode: 'auto' });
    const stack = hood.grid.cells[0].node;
    expect(stack.rows.map(({ size, sizeMode }) => [size, sizeMode])).toEqual([[null, 'auto'], [6, 'manual']]);
    expect(stack.cells.map(({ node }) => node.kind)).toEqual(['canopy', 'apron']);
    expect(runTop(face, hood, profile).kind).toBe('crown');
    expect(regionFinished(gridLeaves(hood.grid)[0])).toBe('three');
    expect(regionBuiltBy(gridLeaves(hood.grid)[0])).toBe('shop');
  } else if (caseId === 2 || caseId === 3) {
    const resolved = { ...hood, ...resolveVertical(hood, profile) };
    expect(resolved).toMatchObject({ z: 72, height: caseId === 3 ? 30 : 18 });
    const pieces = cellPieces(resolved, layoutRun(drawing, face, resolved, DEFAULT_SETTINGS),
      { room: drawing, settings: DEFAULT_SETTINGS }).pieces;
    expect(pieces.map(({ kind, x, z, width, height }) => ({ kind, x, z, width, height }))).toEqual([
      { kind: 'apron', x: 96, z: 72, width: 48, height: 6 },
      { kind: 'canopy', x: 96, z: 78, width: 48, height: caseId === 3 ? 24 : 12 },
    ]);
  } else if (caseId === 4) {
    expect(hood.x).toBe(96.5);
  } else {
    expect(isRoom(drawing)).toBe(true);
    const leaf = gridLeaves(hood.grid)[0];
    for (const kind of ASSEMBLY_REGION_KINDS) {
      leaf.kind = kind;
      leaf.finished = 'four';
      leaf.builtBy = 'stone';
      expect(isRoom(drawing)).toBe(true);
    }
    leaf.kind = 'canopy';
    leaf.builtBy = 'plaster';
    expect(isRoom(drawing)).toBe(false);
    delete leaf.builtBy;
    delete leaf.finished;
    delete hood.assembly;
    expect(isRoom(drawing)).toBe(false);
    hood.assembly = { preset: 'mantel' };
    expect(isRoom(drawing)).toBe(false);
  }
});

it('refuses assembly kinds in ordinary runs (AS1)', () => {
  const ordinary = run({ items: [auto('cell')] });
  const face = wall({ runs: [ordinary] });
  const drawing = room({ walls: [face] });
  const initial = createInitialElevationState({ rooms: [drawing], settings: DEFAULT_SETTINGS, activeRoomId: drawing.id });
  const next = elevationReducer(initial, setCellKind({ wallId: face.id, runId: ordinary.id, cellId: 'cell', kind: 'canopy' }));
  expect(gridLeaves(next.rooms[0].walls[0].runs[0].grid)[0].kind).toBe('cabinet');
});

it('sets and clears region picks and changes assembly kinds (AS1)', () => {
  const face = wall();
  const drawing = room({ walls: [face] });
  const hood = createAssemblyRun({ preset: 'hood', centerX: 120 }, { settings: DEFAULT_SETTINGS, room: drawing, wall: face });
  face.runs = [hood];
  const payload = { wallId: face.id, runId: hood.id, cellId: gridLeaves(hood.grid)[0].id };
  let state = createInitialElevationState({ rooms: [drawing], settings: DEFAULT_SETTINGS, activeRoomId: drawing.id });
  const leaf = () => gridLeaves(state.rooms[0].walls[0].runs[0].grid)[0];
  state = elevationReducer(state, setRegionFields({ ...payload, finished: 'front', builtBy: 'others' }));
  expect([regionFinished(leaf()), regionBuiltBy(leaf())]).toEqual(['front', 'others']);
  state = elevationReducer(state, setCellKind({ ...payload, kind: 'corbel' }));
  expect(leaf()).toMatchObject({ kind: 'corbel', finished: 'front', builtBy: 'others' });
  state = elevationReducer(state, setCellKind({ ...payload, kind: 'shelves' }));
  expect(leaf().kind).toBe('corbel');
  state = elevationReducer(state, setRegionFields({ ...payload, finished: null, builtBy: null }));
  expect(leaf()).not.toHaveProperty('finished');
  expect(leaf()).not.toHaveProperty('builtBy');
  expect([regionFinished(leaf()), regionBuiltBy(leaf())]).toEqual(['three', 'shop']);
});

it.each([
  [{}, { thickness: 0 }, 'four'],
  [{}, { thickness: 4.5 }, 'three'],
  [{ finished: 'front' }, { thickness: 0 }, 'front'],
])('defaults finished sides to four on an island wall (AS1.1)', (leaf, wallSide, expected) => {
  expect(regionFinished(leaf, wallSide)).toBe(expected);
});

const upper = (id, x, width) => run({ id, cabinetTypeId: 2, x, width, z: 54, height: 36, depth: 12 });
const hoodAt = { id: 'hood', x: 0, width: 48, z: 72, height: 18 };

it.each([
  ['fills a narrow gap and touches both uppers', [upper('a', 0, 96), upper('b', 136, 104)], 120,
    { x: 96, width: 40, anchors: { left: false, right: false } }],
  ['stays 48 centered on the click in a wide gap', [upper('a', 0, 96), upper('b', 168, 72)], 120,
    { x: 96, width: 48 }],
  ['keeps a 48 hood inside a wide gap', [upper('a', 0, 96), upper('b', 168, 72)], 165, { x: 120, width: 48 }],
  ['fills to the wall end and anchors there', [upper('b', 30, 210)], 10,
    { x: 0, width: 30, anchors: { left: true, right: false } }],
  ['ignores runs below the hood', [run({ id: 'base', x: 0, width: 240 }), upper('a', 0, 96), upper('b', 136, 104)], 120,
    { x: 96, width: 40 }],
  ['refuses a gap under 24', [upper('a', 0, 110), upper('b', 130, 110)], 120, null],
  ['refuses a click inside a run', [upper('a', 0, 240)], 120, null],
])('%s (AS1.2)', (_, runs, centerX, expected) => {
  const fitted = fitAssemblyRun(hoodAt, centerX, { runs }, 240);
  if (expected === null) expect(fitted).toBeNull();
  else expect(fitted).toMatchObject(expected);
});
