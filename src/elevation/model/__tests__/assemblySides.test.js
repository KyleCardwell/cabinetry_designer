import { expect, it } from 'vitest';
import { room, wall } from '../../../test/builders.js';
import { createAssemblyRun } from '../assemblies.js';
import { setGridCellKind, splitGridCell } from '../cellTree.js';
import { DEFAULT_SETTINGS } from '../constants.js';
import { seenRun, seenRunParts } from '../endViewParts.js';
import { gridLeaves } from '../grid.js';
import { endColumnSection } from '../returnColumn.js';
import { resolveWall, syncRoom } from '../room.js';
import { runEndView } from '../runSide.js';
import { sectionDrawing } from '../sectionDrawing.js';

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
