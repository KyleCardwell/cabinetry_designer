import { expect, it } from 'vitest';
import { auto, room, run, wall } from '../../../test/builders.js';
import { createAssemblyRun, openBackSpans } from '../assemblies.js';
import { assemblyTopSpans, bandRoom, runTopFront } from '../index.js';
import { bandParts } from '../bandParts.js';
import { bandPaths } from '../bandPaths.js';
import { findCell, setGridCellKind, setGridTrackSize, splitGridCell } from '../cellTree.js';
import { CABINET_TYPE_IDS, DEFAULT_SETTINGS } from '../constants.js';
import { seenRun } from '../endViewParts.js';
import { gridLeaves } from '../grid.js';
import { shippingMoldings } from '../items/bandItems.js';
import { resolveWall, syncRoom } from '../room.js';
import { runBands } from '../runBands.js';
import { runScene } from '../runScene.js';
import { runSections } from '../runSections.js';
import { crownDetail } from '../sheetDetails.js';
import { faceParts } from '../drawingPayload.js';
import { elevationKey, elevationLetters } from '../topology.js';
import { pickedMoldings } from './helpers/pickedMoldings.js';

const settings = pickedMoldings(DEFAULT_SETTINGS);

it.each([
  { label: 'wraps a centered island hood crown around its back', centerX: 120, x: 93, crown: 145.75, topMold: 123.75 },
  { label: 'mirrors an offset island hood crown onto its back', centerX: 84, x: 129, crown: 145.75, topMold: 123.75 },
  { label: 'ends hood crown at a thick wall', thickness: 4.5, crown: 85.75, topMold: 74.75 },
  { label: 'ends hood crown at a canopy finished on three sides', finished: 'three', crown: 85.75, topMold: 74.75 },
  { label: 'ends hood crown where a back upper covers it', covered: true, crown: 85.75, topMold: 74.75 },
])('$label (AS3.2)', ({ centerX = 120, x, thickness = 0, finished, covered, crown, topMold }) => {
  const face = wall({ x2: 240, thickness, thicknessOverride: thickness, runs: covered ? [run({
    id: 'back-upper', wallSide: 'back', cabinetTypeId: CABINET_TYPE_IDS.UPPER,
    x: 90, width: 60, z: 54, height: 36, depth: 12, top: 'none',
    autoCount: false, items: [auto('back-cabinet')],
  })] : [] });
  const drawing = room({ walls: [face] });
  const hood = createAssemblyRun({ preset: 'hood', centerX }, { settings, room: drawing, wall: face });
  if (finished) gridLeaves(hood.grid).find(({ kind }) => kind === 'canopy').finished = finished;
  face.runs.push(hood);
  const synced = Object.freeze(syncRoom(drawing, settings));
  const stored = synced.walls[0];
  const resolved = stored.runs.find(({ id }) => id === hood.id);
  expect(openBackSpans(stored, resolved)).toEqual(thickness || covered ? []
    : [{ x: 240 - resolved.x - resolved.width, width: 48 }]);
  const backBands = bandParts(synced, stored, 'back', settings).filter(({ runId }) => runId === hood.id);
  if (x === undefined) expect(backBands).toEqual([]);
  else {
    expect(backBands.find(({ kind }) => kind === 'crown')).toMatchObject({
      id: `${hood.id}:back:crown`, runId: hood.id, x, width: 54, front: 3,
    });
    expect(backBands.find(({ kind }) => kind === 'top_mold').id).toBe(`${hood.id}:back:top_mold`);
    const backRun = bandRoom(synced, settings).walls[0].runs.find(({ id }) => id === `${hood.id}:back`);
    expect(backRun).toMatchObject({ _bandOf: hood.id, x: x + 3, width: 48,
      z: resolved.z, height: resolved.height, overrides: resolved.overrides, outset: 0,
      anchors: { left: false, right: false } });
    expect(gridLeaves(backRun.grid)).toEqual([expect.objectContaining({ depth: 0 })]);
  }
  const footage = shippingMoldings(synced, settings, new Set([hood.id]));
  expect(footage.crown.measured).toBe(crown);
  expect(footage.topMold.measured).toBe(topMold);
});

it('draws and letters flat island hood backs regardless of finished sides (AS3.2)', () => {
  for (const { thickness = 0, finished } of [{}, { thickness: 4.5 }, { finished: 'three' }]) {
    const face = wall({ x2: 240, thickness, thicknessOverride: thickness });
    const drawing = room({ walls: [face] });
    const hood = createAssemblyRun({ preset: 'hood', centerX: 84 }, { settings, room: drawing, wall: face });
    if (finished) gridLeaves(hood.grid).find(({ kind }) => kind === 'canopy').finished = finished;
    face.runs.push(hood);
    const synced = syncRoom(drawing, settings);
    const parts = faceParts(synced, synced.walls[0], 'back', settings);
    const panels = parts.filter(({ kind }) => kind === 'panel').sort((a, b) => a.z - b.z);
    expect(elevationLetters(synced).has(elevationKey(face.id, 'back'))).toBe(thickness === 0);
    if (thickness) expect(panels).toEqual([]);
    else {
      const regions = gridLeaves(hood.grid);
      expect(panels).toEqual([6, 12].map((height, index) => ({
        id: `${regions.find(({ kind }) => kind === (index ? 'canopy' : 'apron')).id}:back`,
        kind: 'panel', runId: hood.id, x: 132, width: 48, z: index ? 78 : 72, height,
        front: 0, back: -22, coversBoxEdges: false,
      })));
    }
    expect(parts.some(({ kind }) => kind === 'crown')).toBe(thickness === 0 && !finished);
  }
});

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

it.each([
  { label: 'jogs around a recessed hood center', depths: [22, 12.875, 22], uppers: false,
    parts: [[93, 22, 25], [115, 10, 15.875], [125, 22, 25]], vertices: Array(4).fill('mitre'), crown: 128.25, topMold: 111.75 },
  { label: 'jogs a recessed hood center into adjacent uppers', depths: [22, 12.875, 22], uppers: true,
    parts: [[93, 22, 25], [115, 10, 15.875], [125, 22, 25]], vertices: Array(8).fill('mitre'), crown: 194.25, topMold: 172.25 },
  { label: 'joins shallow hood ends and miters its deeper center', depths: [12.875, 22, 12.875], uppers: true,
    parts: [[96, 13, 15.875], [109, 22, 25], [131, 13, 15.875]],
    vertices: ['joined', ...Array(4).fill('mitre'), 'joined'], crown: 170, topMold: 153.5 },
  { label: 'fills a hood recess too narrow for both crown returns', depths: [22, 12.875, 22], middleWidth: 4,
    parts: [[93, 54, 25]], vertices: [], crown: 104, topMold: 93 },
  { label: 'merges equal hood depths before jogging to a shallower end', depths: [14, 14, 12.875],
    parts: [[93, 38, 17], [131, 16, 15.875]], vertices: Array(2).fill('mitre'), crown: 91, topMold: 77.25 },
  { label: 'merges a uniform hood top into one crown span', depths: [12.875, 12.875, 12.875],
    parts: [[93, 54, 15.875]], vertices: [], crown: 85.75, topMold: 74.75 },
])('$label (AS3.1)', ({ depths, uppers, middleWidth, parts, vertices, crown, topMold }) => {
  const face = wall({ x2: 240, runs: uppers ? [66, 144].map((x, index) => run({
    id: `upper-${index}`, cabinetTypeId: CABINET_TYPE_IDS.UPPER, x, width: 30, z: 54, height: 36, depth: 12,
    top: 'crown', autoCount: false, items: [auto(`cabinet-${index}`)],
    ends: { left: { type: 'none' }, right: { type: 'none' } },
  })) : [] });
  const drawing = room({ walls: [face] });
  const hood = createAssemblyRun({ preset: 'hood', centerX: 120 }, { settings, room: drawing, wall: face });
  const canopy = gridLeaves(hood.grid).find(({ kind }) => kind === 'canopy');
  let nextId = 0;
  hood.grid = splitGridCell(hood.grid, canopy.id, 'across', 3, () => `jog-${nextId++}`);
  const canopies = gridLeaves(hood.grid).filter(({ kind }) => kind === 'canopy');
  canopies.forEach((leaf, index) => {
    if (depths[index] === 22) delete leaf.shape;
    else leaf.shape = { ...leaf.shape, topDepth: depths[index] };
  });
  if (middleWidth) {
    const { parent, cell } = findCell(hood.grid, canopies[1].id);
    hood.grid = setGridTrackSize(hood.grid, parent.cols[cell.col].id, middleWidth);
  }
  face.runs.push(hood);
  const synced = Object.freeze(syncRoom(drawing, settings));
  const view = resolveWall(synced, synced.walls[0]);
  const resolved = view.runs.find(({ id }) => id === hood.id);
  const spans = assemblyTopSpans(synced, view, resolved, settings);
  expect(spans).toHaveLength(parts.length);
  const paths = bandPaths(synced, settings).paths.filter(({ kind }) => kind === 'crown');
  expect(paths.flatMap(({ vertices }) => vertices.map(({ type }) => type))).toEqual(vertices);
  const crowns = bandParts(synced, synced.walls[0], 'front', settings)
    .filter(({ kind, runId }) => kind === 'crown' && runId === hood.id);
  expect(crowns.map(({ x, width, front }) => [x, width, front])).toEqual(parts);
  expect(crowns.map(({ id }) => id)).toEqual(parts.map((_, i) => `${hood.id}:crown${i ? `:${i + 1}` : ''}`));
  const footage = shippingMoldings(synced, settings);
  expect(footage.crown.measured).toBe(crown);
  expect(footage.topMold.measured).toBe(topMold);
  const hoodOnly = shippingMoldings(synced, settings, new Set([hood.id]));
  const uppersOnly = shippingMoldings(synced, settings, new Set(['upper-0', 'upper-1']));
  expect(hoodOnly.crown.measured + uppersOnly.crown.measured).toBe(crown);
  expect(hoodOnly.topMold.measured + uppersOnly.topMold.measured).toBe(topMold);
  expect(hoodOnly.crown.measured).toBeGreaterThan(0);
  const preview = runBands(synced, view, resolved, settings, runScene(synced, view, resolved, settings));
  const moldings = bandParts(synced, synced.walls[0], 'front', settings).filter(({ runId }) => runId === hood.id);
  for (const [kind, partKind] of [['crown', 'crown'], ['topMold', 'top_mold']]) {
    const members = moldings.filter(({ kind }) => kind === partKind);
    const x = Math.min(...members.map(({ x }) => x));
    expect(preview[kind]).toMatchObject({ x,
      width: Math.max(...members.map(({ x, width }) => x + width)) - x });
  }
  const bands = bandRoom(synced, settings);
  expect(bandRoom(synced, settings)).toBe(bands);
  expect(bandRoom(bands, settings)).toBe(bands);
  expect(Object.isFrozen(bands)).toBe(true);
  for (const span of bands.walls[0].runs.filter(({ _bandOf }) => _bandOf === hood.id)) {
    expect(Object.isFrozen(span)).toBe(true);
    expect(span).toMatchObject({ z: resolved.z, height: resolved.height, depth: resolved.depth,
      wallSide: resolved.wallSide, overrides: resolved.overrides });
  }
  expect(bands === synced).toBe(parts.length === 1);
});
