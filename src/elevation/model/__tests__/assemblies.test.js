import { expect, it } from 'vitest';
import { auto, room, run, wall } from '../../../test/builders.js';
import { ASSEMBLY_REGION_KINDS, createAssemblyRun, fitAssemblyRun, isAssembly, regionBuiltBy, regionFinished } from '../assemblies.js';
import { DEFAULT_SETTINGS } from '../constants.js';
import { gridLeaves } from '../grid.js';
import { resolveProfile, resolveVertical } from '../profile.js';
import { cellPieces } from '../cells.js';
import { assemblyRegions } from '../assemblyRegions.js';
import { setGridCellKind, setGridRegionFields } from '../cellTree.js';
import { frontDepth } from '../corners.js';
import { layoutRun } from '../faceLayouts.js';
import { resolveWall, syncRoom } from '../room.js';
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
    expect(stack.cells[0].node.shape).toEqual({ type: 'sloped' });
    expect(stack.cells[1].node.shape).toBeUndefined();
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
    delete leaf.shape;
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

const hoodAt = { id: 'hood', x: 0, width: 48, z: 72, height: 18 };

it.each([
  ['fills a narrow gap and touches both uppers', [
    run({ id: 'a', cabinetTypeId: 2, x: 0, width: 96, z: 54, height: 36, depth: 12 }),
    run({ id: 'b', cabinetTypeId: 2, x: 136, width: 104, z: 54, height: 36, depth: 12 }),
  ], 120,
    { x: 96, width: 40, anchors: { left: false, right: false } }],
  ['stays 48 centered on the click in a wide gap', [
    run({ id: 'a', cabinetTypeId: 2, x: 0, width: 96, z: 54, height: 36, depth: 12 }),
    run({ id: 'b', cabinetTypeId: 2, x: 168, width: 72, z: 54, height: 36, depth: 12 }),
  ], 120,
    { x: 96, width: 48 }],
  ['keeps a 48 hood inside a wide gap', [
    run({ id: 'a', cabinetTypeId: 2, x: 0, width: 96, z: 54, height: 36, depth: 12 }),
    run({ id: 'b', cabinetTypeId: 2, x: 168, width: 72, z: 54, height: 36, depth: 12 }),
  ], 165, { x: 120, width: 48 }],
  ['fills to the wall end and anchors there', [
    run({ id: 'b', cabinetTypeId: 2, x: 30, width: 210, z: 54, height: 36, depth: 12 }),
  ], 10,
    { x: 0, width: 30, anchors: { left: true, right: false } }],
  ['ignores runs below the hood', [
    run({ id: 'base', x: 0, width: 240 }),
    run({ id: 'a', cabinetTypeId: 2, x: 0, width: 96, z: 54, height: 36, depth: 12 }),
    run({ id: 'b', cabinetTypeId: 2, x: 136, width: 104, z: 54, height: 36, depth: 12 }),
  ], 120,
    { x: 96, width: 40 }],
  ['refuses a gap under 24', [
    run({ id: 'a', cabinetTypeId: 2, x: 0, width: 110, z: 54, height: 36, depth: 12 }),
    run({ id: 'b', cabinetTypeId: 2, x: 130, width: 110, z: 54, height: 36, depth: 12 }),
  ], 120, null],
  ['refuses a click inside a run', [
    run({ id: 'a', cabinetTypeId: 2, x: 0, width: 240, z: 54, height: 36, depth: 12 }),
  ], 120, null],
])('%s (AS1.2)', (_, runs, centerX, expected) => {
  const fitted = fitAssemblyRun(hoodAt, centerX, { runs }, 240);
  if (expected === null) expect(fitted).toBeNull();
  else expect(fitted).toMatchObject(expected);
});

it.each([
  ['uses the default upper front when alone', [], {}, 22, 22, 12.875],
  ['uses the deeper beside upper front', [
    run({ id: 'left', cabinetTypeId: 2, x: 66, width: 30, z: 54, height: 36, depth: 12 }),
    run({ id: 'right', cabinetTypeId: 2, x: 144, width: 30, z: 54, height: 36, depth: 15 }),
  ], {}, 22, 22, 15.875],
  ['ignores an upper beyond the adjacent gap', [
    run({ id: 'left', cabinetTypeId: 2, x: 64, width: 30, z: 54, height: 36, depth: 15 }),
  ], {}, 22, 22, 12.875],
  ['caps the auto top at the region bottom', [], { depth: 10 }, 22, 10, 10],
  ['uses the explicit top depth', [], { shape: { type: 'sloped', topDepth: 14 } }, 22, 22, 14],
  ['caps both depths after the run is reduced', [], { shape: { type: 'sloped', topDepth: 20 } }, 18, 18, 18],
])('%s (AS2)', (_, neighbors, fields, runDepth, bottomDepth, topDepth) => {
  const face = wall({ x2: 240, runs: neighbors });
  const drawing = room({ walls: [face] });
  const hood = createAssemblyRun({ preset: 'hood', centerX: 120 },
    { settings: DEFAULT_SETTINGS, room: drawing, wall: face });
  Object.assign(gridLeaves(hood.grid).find(({ kind }) => kind === 'canopy'), fields);
  hood.depth = runDepth;
  face.runs.push(hood);
  const synced = syncRoom(drawing, DEFAULT_SETTINGS);
  const view = resolveWall(synced, synced.walls[0]);
  const resolved = view.runs.find(({ id }) => id === hood.id);
  const cells = cellPieces(resolved, layoutRun(synced, view, resolved, DEFAULT_SETTINGS),
    { room: synced, settings: DEFAULT_SETTINGS });
  const regions = assemblyRegions(synced, view, resolved, cells, DEFAULT_SETTINGS);
  expect(regions.map(({ kind }) => kind)).toEqual(['apron', 'canopy']);
  expect(regions[0]).toMatchObject({ bottomDepth: runDepth, topDepth: runDepth });
  expect(regions[0]).not.toHaveProperty('outline');
  expect(regions[1]).toMatchObject({ x: 96, z: 78, width: 48, height: 12,
    back: 0, front: Math.max(bottomDepth, topDepth), bottomDepth, topDepth });
  if (bottomDepth === topDepth) expect(regions[1]).not.toHaveProperty('outline');
  else expect(regions[1].outline).toEqual([[0, 78, 0], [bottomDepth, 78, 0], [topDepth, 90, 0], [0, 90, 0]]);
});

it('uses the hood run depth as its finished front (AS2)', () => {
  const face = wall({ x2: 240 });
  const drawing = room({ walls: [face] });
  const hood = createAssemblyRun({ preset: 'hood', centerX: 120 },
    { settings: DEFAULT_SETTINGS, room: drawing, wall: face });
  expect(frontDepth(hood, DEFAULT_SETTINGS)).toBe(22);
});

it('validates region shapes and refuses top depths beyond the run (AS2)', () => {
  const face = wall({ x2: 240 });
  const drawing = room({ walls: [face], wallOrder: [face.id] });
  const hood = createAssemblyRun({ preset: 'hood', centerX: 120 },
    { settings: DEFAULT_SETTINGS, room: drawing, wall: face });
  face.runs = [hood];
  const canopy = gridLeaves(hood.grid)[0];
  for (const shape of [{ type: 'sloped' }, { type: 'sloped', topDepth: 14 }]) {
    canopy.shape = shape;
    expect(isRoom(drawing)).toBe(true);
  }
  for (const shape of [null, { type: 'curved' }, { type: 'sloped', extra: true },
    { type: 'sloped', topDepth: 0 }, { type: 'sloped', topDepth: Infinity }, { type: 'sloped', topDepth: '14' }]) {
    canopy.shape = shape;
    expect(isRoom(drawing)).toBe(false);
  }
  canopy.shape = { type: 'sloped', topDepth: 14 };
  canopy.kind = 'void';
  expect(isRoom(drawing)).toBe(false);
  canopy.kind = 'cabinet';
  expect(isRoom(drawing)).toBe(true);
  delete hood.assembly;
  expect(isRoom(drawing)).toBe(false);
  hood.assembly = { preset: 'hood' };
  const payload = { wallId: face.id, runId: hood.id, cellId: canopy.id };
  let state = createInitialElevationState({ rooms: [drawing], settings: DEFAULT_SETTINGS, activeRoomId: drawing.id });
  const leaf = () => gridLeaves(state.rooms[0].walls[0].runs[0].grid)[0];
  state = elevationReducer(state, setRegionFields({ ...payload, shape: { type: 'sloped', topDepth: 23 } }));
  expect(leaf().shape).toEqual({ type: 'sloped', topDepth: 14 });
  state = elevationReducer(state, setRegionFields({ ...payload, shape: { type: 'sloped', topDepth: 16 } }));
  expect(leaf().shape).toEqual({ type: 'sloped', topDepth: 16 });
  state = elevationReducer(state, setCellKind({ ...payload, kind: 'corbel' }));
  expect(leaf()).toMatchObject({ kind: 'corbel', shape: { type: 'sloped', topDepth: 16 } });
  state = elevationReducer(state, setRegionFields({ ...payload, shape: null }));
  expect(leaf()).not.toHaveProperty('shape');
  state = elevationReducer(state, setRegionFields({ ...payload, shape: { type: 'sloped' } }));
  state = elevationReducer(state, setCellKind({ ...payload, kind: 'void' }));
  expect(leaf()).not.toHaveProperty('shape');
  const grid = state.rooms[0].walls[0].runs[0].grid;
  expect(setGridRegionFields(grid, canopy.id, { shape: { type: 'sloped' } })).toBe(grid);
  const square = setGridCellKind(grid, canopy.id, 'canopy', true);
  expect(gridLeaves(square)[0]).not.toHaveProperty('shape');
});
