import { expect, it } from 'vitest';
import { room, wall } from '../../../test/builders.js';
import { createAssemblyRun } from '../assemblies.js';
import { splitGridCell } from '../cellTree.js';
import { DEFAULT_SETTINGS } from '../constants.js';
import { seenRun, seenRunParts } from '../endViewParts.js';
import { gridLeaves } from '../grid.js';
import { endColumnSection } from '../returnColumn.js';
import { resolveWall, syncRoom } from '../room.js';
import { runEndView } from '../runSide.js';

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
