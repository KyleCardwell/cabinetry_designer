import { expect, it } from 'vitest';
import { auto, room, run, wall } from '../../../test/builders.js';
import { createAssemblyRun } from '../assemblies.js';
import { runTopFront } from '../index.js';
import { bandParts } from '../bandParts.js';
import { bandPaths } from '../bandPaths.js';
import { setGridCellKind, splitGridCell } from '../cellTree.js';
import { CABINET_TYPE_IDS, DEFAULT_SETTINGS } from '../constants.js';
import { seenRun } from '../endViewParts.js';
import { gridLeaves } from '../grid.js';
import { shippingMoldings } from '../items/bandItems.js';
import { resolveWall, syncRoom } from '../room.js';
import { runSections } from '../runSections.js';
import { crownDetail } from '../sheetDetails.js';
import { pickedMoldings } from './helpers/pickedMoldings.js';

const settings = pickedMoldings(DEFAULT_SETTINGS);

it.each([
  { label: 'returns a lone hood crown to the wall', uppers: false, topFront: 12.875,
    pathCount: 1, vertices: [], x: 93, width: 54, front: 15.875, crown: 85.75, topMold: 74.75 },
  { label: 'joins the hood crown straight through adjacent uppers', uppers: true, topFront: 12.875,
    pathCount: 1, vertices: ['joined', 'joined'], x: 96, width: 48, front: 15.875, crown: 145.75, topMold: 134.75 },
  { label: 'miters a deeper hood crown into adjacent uppers', uppers: true, topDepth: 16, topFront: 16,
    pathCount: 1, vertices: ['mitre', 'mitre', 'mitre', 'mitre'], x: 93, width: 54, front: 19, crown: 158, topMold: 141.5 },
  { label: 'miters deeper upper crowns into a shallow hood', uppers: true, topDepth: 10, topFront: 10,
    pathCount: 1, vertices: ['mitre', 'mitre', 'mitre', 'mitre'], x: 99, width: 42, front: 13, crown: 157.5, topMold: 141 },
  { label: 'ends upper crowns against a hood on a higher crown line', uppers: true, raised: true, topFront: 12.875,
    pathCount: 3, vertices: [], x: 93, width: 54, front: 15.875, crown: 183.5, topMold: 161.5 },
])('$label (AS3)', ({ uppers, topDepth, raised, topFront, pathCount, vertices, x, width, front, crown, topMold }) => {
  const face = wall({ x2: 240, runs: uppers ? [66, 144].map((x, index) => run({
    id: `upper-${index}`, cabinetTypeId: CABINET_TYPE_IDS.UPPER, x, width: 30, z: 54, height: 36, depth: 12,
    top: 'crown', autoCount: false, items: [auto(`cabinet-${index}`)],
    ends: { left: { type: 'none' }, right: { type: 'none' } },
  })) : [] });
  const drawing = room({ walls: [face], ...(raised ? { crownLines: [{ id: 'raised', height: 102 }] } : {}) });
  const hood = createAssemblyRun({ preset: 'hood', centerX: 120 }, { settings, room: drawing, wall: face });
  if (topDepth !== undefined) gridLeaves(hood.grid).find(({ kind }) => kind === 'canopy').shape.topDepth = topDepth;
  if (raised) hood.crownLineId = 'raised';
  face.runs.push(hood);
  const synced = syncRoom(drawing, settings);
  const view = resolveWall(synced, synced.walls[0]);
  const resolved = view.runs.find(({ id }) => id === hood.id);
  expect(runTopFront(synced, view, resolved, settings)).toBe(topFront);
  const paths = bandPaths(synced, settings).paths.filter(({ kind }) => kind === 'crown');
  expect(paths).toHaveLength(pathCount);
  expect(paths.flatMap(({ vertices }) => vertices.map(({ type }) => type))).toEqual(vertices);
  if (raised) {
    const upperPaths = paths.filter(({ segments }) => segments.some(({ runId }) => runId !== hood.id));
    expect(upperPaths).toHaveLength(2);
    for (const path of upperPaths) {
      expect([path.start, path.end]).toContainEqual(expect.objectContaining({
        type: 'die-in', against: { kind: 'run', id: hood.id },
      }));
    }
  } else {
    expect([paths[0].start.type, paths[0].end.type]).toEqual(['return', 'return']);
  }
  expect(bandParts(synced, synced.walls[0], 'front', settings)
    .find(({ kind, runId }) => kind === 'crown' && runId === hood.id)).toMatchObject({ x, width, front });
  const footage = shippingMoldings(synced, settings);
  expect(footage.crown.measured).toBe(crown);
  expect(footage.topMold.measured).toBe(topMold);
});

it.each([
  ['uses the deepest non-open region across a nested canopy', true, 14],
  ['uses the run depth when its whole top is open', false, 22],
])('%s (AS3)', (_, split, expected) => {
  const face = wall({ x2: 240 });
  const drawing = room({ walls: [face] });
  const hood = createAssemblyRun({ preset: 'hood', centerX: 120 }, { settings, room: drawing, wall: face });
  const canopy = gridLeaves(hood.grid).find(({ kind }) => kind === 'canopy');
  if (split) {
    let nextId = 0;
    hood.grid = splitGridCell(hood.grid, canopy.id, 'across', 3, () => `split-${nextId++}`);
    const canopies = gridLeaves(hood.grid).filter(({ kind }) => kind === 'canopy');
    canopies[0].shape.topDepth = 14;
    hood.grid = setGridCellKind(hood.grid, canopies[1].id, 'void', true);
  } else hood.grid = setGridCellKind(hood.grid, canopy.id, 'void', true);
  face.runs = [hood];
  expect(runTopFront(drawing, face, hood, settings)).toBe(expected);
});

it('draws hood crown sections and the cabinet detail at the top front (AS3)', () => {
  const face = wall({ x2: 240 });
  const drawing = room({ walls: [face] });
  const hood = createAssemblyRun({ preset: 'hood', centerX: 120 }, { settings, room: drawing, wall: face });
  face.runs = [hood];
  const synced = syncRoom(drawing, settings);
  const view = resolveWall(synced, synced.walls[0]);
  const resolved = view.runs[0];
  expect(runSections(synced, view, resolved, settings).find(({ piece }) => piece === 'crown'))
    .toMatchObject({ z: 91.5, height: 4.5, back: 13.125, front: 15.875 });
  expect(seenRun(synced, view, resolved, 'left', settings).pieces.find(({ piece }) => piece === 'crown'))
    .toMatchObject({ back: 0, front: 15.875 });
  const detail = crownDetail(synced, view, resolved, settings);
  expect(detail.dims.at(-1)).toMatchObject({ p1: [12.875, 90], text: '3"' });
  expect(detail.parts[2].loop.points).toEqual([[0, 72], [12.875, 72], [12.875, 90], [0, 90]]);
});
