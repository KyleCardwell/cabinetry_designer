import { expect, it } from 'vitest';
import { room, wall } from '../../../test/builders.js';
import { createAssemblyRun } from '../assemblies.js';
import { assemblySideDrawing } from '../assemblySideView.js';
import { setGridCellKind, splitGridCell } from '../cellTree.js';
import { DEFAULT_SETTINGS } from '../constants.js';
import { seenRun, seenRunParts } from '../endViewParts.js';
import { endViewDrawing } from '../endViews.js';
import { gridLeaves } from '../grid.js';
import { endColumnSection } from '../returnColumn.js';
import { resolveWall, syncRoom } from '../room.js';
import { runEndView } from '../runSide.js';
import { sectionDrawing } from '../sectionDrawing.js';
import { pickedMoldings } from './helpers/pickedMoldings.js';

it.each([
  ['joins the island hood crown across an end view', 'end'],
  ['cuts the island hood crown separately at front and back', 'section'],
  ['includes the back crown in the hood side card bounds', 'card'],
])('%s (AS3.2)', (_, kind) => {
  const settings = pickedMoldings(DEFAULT_SETTINGS);
  const face = wall({ x2: 240, thickness: 0, thicknessOverride: 0 });
  const drawing = room({ walls: [face] });
  const hood = createAssemblyRun({ preset: 'hood', centerX: 120 }, { settings, room: drawing, wall: face });
  face.runs = [hood];
  const synced = syncRoom(drawing, settings);
  const view = resolveWall(synced, synced.walls[0]);
  const resolved = view.runs[0];
  const side = kind === 'end'
    ? endViewDrawing(synced, { kind: 'wall', wallId: face.id, endpoint: 'start' }, settings)
    : kind === 'section'
      ? sectionDrawing(synced, { id: 'cut', wallId: face.id, from: 'left', value: 120, look: 'right' }, settings)
      : assemblySideDrawing(synced, view, resolved, settings);
  const crowns = side.parts.filter(({ kind }) => kind === 'crown');
  if (kind === 'section') {
    expect(crowns.map(({ x, width, beyond }) => [x - side.wallPlane, x + width - side.wallPlane, !!beyond]))
      .toEqual([[13.125, 15.875, false], [-3, -0.25, false]]);
    expect(side.parts.filter(({ kind }) => kind === 'top_mold')).toHaveLength(2);
  } else {
    expect(crowns).toHaveLength(1);
    expect(crowns[0].width).toBe(18.875);
    expect(side.parts.filter(({ kind }) => kind === 'top_mold')).toHaveLength(1);
    if (kind === 'end') for (const end of ['left', 'right']) {
      const own = endViewDrawing(synced, { kind: 'run', wallId: face.id, runId: hood.id, side: end }, settings);
      const ownCrowns = own.parts.filter(({ kind }) => kind === 'crown');
      expect(ownCrowns).toHaveLength(1);
      expect(ownCrowns[0].width).toBe(18.875);
    }
    if (kind === 'card') {
      expect([crowns[0].x, crowns[0].x + crowns[0].width]).toEqual([-3, 15.875]);
      expect(side.bounds.left).toBe(-3);
    }
  }
});

it.each([
  ['draws each hood region in a side column', true],
  ['draws the full hood body without a column', false],
])('%s (AS2)', (_, withColumn) => {
  const face = wall({ x2: 240 });
  const drawing = room({ walls: [face] });
  const hood = createAssemblyRun({ preset: 'hood', centerX: 120 },
    { settings: DEFAULT_SETTINGS, room: drawing, wall: face });
  face.runs = [hood];
  const synced = syncRoom(drawing, DEFAULT_SETTINGS);
  const view = resolveWall(synced, synced.walls[0]);
  const resolved = view.runs[0];
  const column = withColumn ? endColumnSection(synced, view, resolved, 'left', DEFAULT_SETTINGS) : null;
  const body = runEndView(synced, view, resolved, 'left', DEFAULT_SETTINGS, { returnEnd: true, column })
    .filter(({ piece }) => piece === 'box' || piece === 'faces');
  const bodyShape = body.map(({ piece, z, height, back, front, outline }) =>
    ({ piece, z, height, back, front, ...(outline ? { outline } : {}) }));
  expect(bodyShape).toEqual(withColumn ? [
    { piece: 'box', z: 72, height: 6, back: 0, front: 22 },
    { piece: 'box', z: 78, height: 12, back: 0, front: 22,
      outline: [[0, 78, 0], [22, 78, 0], [12.875, 90, 0], [0, 90, 0]] },
  ] : [{ piece: 'box', z: 72, height: 18, back: 0, front: 22 }]);
  if (withColumn) {
    expect(body.map(({ idSuffix }) => idSuffix)).toEqual(column.regions.map(({ id }) => `:${id}`));
  }
});

it('places split canopy regions at their own nearness in a left side view (AS2)', () => {
  const face = wall({ x2: 240 });
  const drawing = room({ walls: [face] });
  const hood = createAssemblyRun({ preset: 'hood', centerX: 120 },
    { settings: DEFAULT_SETTINGS, room: drawing, wall: face });
  const canopy = gridLeaves(hood.grid).find(({ kind }) => kind === 'canopy');
  let nextId = 0;
  hood.grid = splitGridCell(hood.grid, canopy.id, 'across', 3, () => `split-${nextId++}`);
  gridLeaves(hood.grid).find(({ id }) => id === canopy.id).depth = 10;
  face.runs = [hood];
  const synced = syncRoom(drawing, DEFAULT_SETTINGS);
  const view = resolveWall(synced, synced.walls[0]);
  const resolved = view.runs[0];
  const entry = seenRun(synced, view, resolved, 'left', DEFAULT_SETTINGS);
  const { parts } = seenRunParts(synced, synced.walls[0], entry, DEFAULT_SETTINGS, {
    key: 'side', xOf: (depth) => depth, sOf: (_, x) => x, fromLeft: true, total: 22, panels: [],
  });
  const canopies = parts.filter(({ kind, z }) => kind === 'profile' && z === 78);
  expect(canopies.map(({ front, width }) => ({ front, width }))).toEqual([
    { front: -96, width: 10 }, { front: -112, width: 22 }, { front: -128, width: 22 },
  ]);
});

it('draws each jogged hood top span at its own depth and nearness from the left (AS3.1)', () => {
  const settings = pickedMoldings(DEFAULT_SETTINGS);
  const face = wall({ x2: 240 });
  const drawing = room({ walls: [face] });
  const hood = createAssemblyRun({ preset: 'hood', centerX: 120 }, { settings, room: drawing, wall: face });
  const canopy = gridLeaves(hood.grid).find(({ kind }) => kind === 'canopy');
  let nextId = 0;
  hood.grid = splitGridCell(hood.grid, canopy.id, 'across', 3, () => `jog-${nextId++}`);
  gridLeaves(hood.grid).filter(({ kind }) => kind === 'canopy').forEach((leaf, index) => {
    if (index !== 1) delete leaf.shape;
  });
  face.runs = [hood];
  const synced = syncRoom(drawing, settings);
  const view = resolveWall(synced, synced.walls[0]);
  const entry = seenRun(synced, view, view.runs[0], 'left', settings);
  const crowns = entry.pieces.filter(({ piece }) => piece === 'crown');
  expect(crowns.map(({ back, front, x, width }) => [back, front, x, width])).toEqual([
    [0, 25, 96, 16], [13.125, 15.875, 112, 16], [22.25, 25, 128, 16],
  ]);
  const molds = entry.pieces.filter(({ piece }) => piece === 'top_mold');
  expect(molds.map(({ x, width }) => [x, width])).toEqual([[96, 16], [112, 16], [128, 16]]);
  const { parts } = seenRunParts(synced, synced.walls[0], entry, settings, {
    key: 'side', xOf: (depth) => depth, sOf: (_, x) => x, fromLeft: true, total: 25, panels: [],
  });
  const projected = parts.filter(({ kind }) => kind === 'crown');
  expect(projected.map(({ back, front }) => [back, front])).toEqual([
    [-112, -96], [-128, -112], [-144, -128],
  ]);
  expect(new Set(projected.map(({ id }) => id)).size).toBe(3);
});

it('cuts the crossed hood crown span and sees the next span beyond (AS3.1)', () => {
  const settings = pickedMoldings(DEFAULT_SETTINGS);
  const face = wall({ x2: 240, thickness: 4.5 });
  const drawing = room({ walls: [face] });
  const hood = createAssemblyRun({ preset: 'hood', centerX: 120 }, { settings, room: drawing, wall: face });
  const canopy = gridLeaves(hood.grid).find(({ kind }) => kind === 'canopy');
  let nextId = 0;
  hood.grid = splitGridCell(hood.grid, canopy.id, 'across', 3, () => `jog-${nextId++}`);
  gridLeaves(hood.grid).filter(({ kind }) => kind === 'canopy').forEach((leaf, index) => {
    if (index !== 1) delete leaf.shape;
  });
  face.runs = [hood];
  const synced = syncRoom(drawing, settings);
  const section = { id: 'cut', wallId: face.id, from: 'left', value: 120, look: 'right' };
  const crowns = sectionDrawing(synced, section, settings).parts.filter(({ kind }) => kind === 'crown');
  expect(crowns.map(({ x, width, beyond }) => [x + width, !!beyond])).toEqual([
    [20.375, false], [29.5, true],
  ]);
});

it.each([
  ['cuts the apron and sloped canopy in a cross section', false],
  ['cuts the apron and sees the right canopy beyond an empty region', true],
])('%s (AS2)', (_, split) => {
  const face = wall({ x2: 240, thickness: 4.5 });
  const drawing = room({ walls: [face] });
  const hood = createAssemblyRun({ preset: 'hood', centerX: 120 },
    { settings: DEFAULT_SETTINGS, room: drawing, wall: face });
  const canopy = gridLeaves(hood.grid).find(({ kind }) => kind === 'canopy');
  if (split) {
    let nextId = 0;
    hood.grid = splitGridCell(hood.grid, canopy.id, 'across', 3, () => `split-${nextId++}`);
    const canopies = gridLeaves(hood.grid).filter(({ kind }) => kind === 'canopy');
    hood.grid = setGridCellKind(hood.grid, canopies[1].id, 'void', true);
  }
  const leaves = gridLeaves(hood.grid);
  const apron = leaves.find(({ kind }) => kind === 'apron');
  const seenCanopy = leaves.filter(({ kind }) => kind === 'canopy').at(-1);
  face.runs = [hood];
  const synced = syncRoom(drawing, DEFAULT_SETTINGS);
  const section = { id: 'cut', wallId: face.id, from: 'left', value: 120, look: 'right' };
  const body = sectionDrawing(synced, section, DEFAULT_SETTINGS).parts.filter(({ kind }) => kind === 'profile');
  expect(body.map(({ id, x, z, width, height, outline, beyond }) => ({
    region: leaves.find((leaf) => id.endsWith(`:${leaf.id}`))?.id,
    x, z, width, height, beyond: !!beyond, ...(outline ? { outline } : {}),
  }))).toEqual([
    { region: apron.id, x: 4.5, z: 72, width: 22, height: 6, beyond: false },
    { region: seenCanopy.id, x: 4.5, z: 78, width: 22, height: 12, beyond: split,
      outline: [[4.5, 78, 0], [26.5, 78, 0], [17.375, 90, 0], [4.5, 90, 0]] },
  ]);
});
