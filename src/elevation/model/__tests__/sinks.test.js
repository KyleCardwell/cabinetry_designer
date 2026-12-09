import { expect, it } from 'vitest';
import {
  DEFAULT_SETTINGS, resolveSink, runScene, runSinks, sinkDefaults, sinkOutline, sinkRoomKind,
} from '../index.js';
import { gridLeaves } from '../grid.js';
import { faceDrawing } from '../drawingPayload.js';
import { vesselOutline } from '../sinks.js';
import { starterFixtureShapes } from '../fixtureShapes.js';
import { resolveWall, syncRoom } from '../room.js';
import { isProfileGeometry } from '../sectionProfiles.js';
import { auto, room, run, wall } from '../../../test/builders.js';

it.each([{ cases: [
  { name: 'Bath faucet', faucet: { mount: 'deck' },
    bounds: { x: 29, z: 36, width: 2, height: 7 }, front: 9.625, back: 3.625, top: 43,
    planCircle: [30, 4.625, 1], spout: [[29.625, 9.625], [30.375, 9.625], [30.375, 5.625], [29.625, 5.625]] },
  { name: 'Bath faucet', faucet: { mount: 'deck', offset: 4, behind: 1 },
    bounds: { x: 33, z: 36, width: 2, height: 7 }, front: 10.625, back: 4.625, top: 43,
    planCircle: [34, 5.625, 1] },
  { name: 'Wall-mount bath faucet', faucet: { mount: 'wall' },
    bounds: { x: 28.5, z: 44.5, width: 3, height: 3 }, front: 8, back: 0, top: 47.5,
    frontCircles: [[30, 46, 1.5], [30, 46, 0.375]] },
  { name: 'Wall-mount bath faucet', faucet: { mount: 'wall', height: 12 },
    bounds: { x: 28.5, z: 46.5, width: 3, height: 3 }, front: 8, back: 0, top: 49.5,
    frontCircles: [[30, 48, 1.5], [30, 48, 0.375]] },
  { faucet: { shapeId: 'gone', mount: 'deck' } },
] }])('places deck and wall faucets and warns for missing shapes (PL4)', ({ cases }) => {
  const settings = { ...DEFAULT_SETTINGS,
    shapes: starterFixtureShapes().filter(({ name }) => ['Bath faucet', 'Wall-mount bath faucet'].includes(name)) };
  const checkCircle = (points, [x, y, radius], expectedBulge) => {
    const arcs = loopArcs(points);
    expect(arcs).toHaveLength(2);
    for (const { center, bulge } of arcs) {
      expect(center[0]).toBeCloseTo(x, 6);
      expect(center[1]).toBeCloseTo(y, 6);
      expect(bulge).toBe(expectedBulge);
    }
    for (const [px, py] of points) expect(Math.hypot(px - x, py - y)).toBeCloseTo(radius, 6);
  };
  for (const { name, faucet, bounds, front, back, top, planCircle, spout, frontCircles } of cases) {
    const shape = settings.shapes.find((shape) => shape.name === name);
    const design = syncRoom(room({ name: 'Kitchen', walls: [wall({ runs: [run({
      width: 60, autoCount: false, top: 'wood', items: [{ ...auto('C'), purpose: 'sink',
        sink: { width: 20, depth: 16, radius: 2, faucet: { shapeId: shape?.id, ...faucet } },
        face: { type: 'door', size: null } }],
    })] })] }), settings);
    const view = resolveWall(design, design.walls[0]);
    const placed = runSinks(design, view, view.runs[0], settings);
    const [sink] = placed;
    expect(sink).toMatchObject({ u: 30, vFront: 22.625, vBack: 6.625, zTop: 36 });
    if (!shape) {
      expect(sink).not.toHaveProperty('faucet');
      expect(placed.warnings).toEqual([{ code: 'faucet-shape-missing', cellId: 'C', runId: 'run-1',
        message: "A faucet's shape is missing from the library." }]);
      const support = structuredClone(view.runs[0]);
      delete gridLeaves(support.grid).find(({ id }) => id === 'C').sink.faucet;
      expect(sink.plan).toEqual(runSinks(design, view, support, settings)[0].plan);
      continue;
    }
    expect(placed.warnings).toEqual([]);
    expect(sink.faucet).toMatchObject({ id: 'sink:C:faucet', shapeName: name,
      plan: { top }, elevation: { bounds, front, back } });
    expect(sink.faucet.plan.loops).toHaveLength(2);
    expect(sink.faucet.plan.loops.every(({ closed }) => closed)).toBe(true);
    if (planCircle) checkCircle(sink.faucet.plan.loops[0].points, planCircle, -1);
    if (spout) expect(sink.faucet.plan.loops[1].points).toEqual(spout.map(([x, y]) => [x, y, 0]));
    if (frontCircles) {
      expect(sink.faucet.elevation.outlines).toHaveLength(2);
      sink.faucet.elevation.outlines.forEach(({ closed, outline }, i) => {
        expect(closed).toBe(true);
        checkCircle(outline, frontCircles[i], 1);
      });
    }
  }
});

it.each([{ cases: [
  { sink: { shape: 'rectangle', radius: 2, height: 5 },
    points: [[20, 41], [20, 38], [22, 36], [38, 36], [40, 38], [40, 41]],
    centers: [[22, 38], [38, 38]] },
  { sink: { shape: 'oval', height: 5 },
    points: [[20, 41], [25, 36], [35, 36], [40, 41]], centers: [[25, 41], [35, 41]] },
  { sink: { shape: 'round', width: 16, height: 6 },
    points: [[22, 42], [28, 36], [32, 36], [38, 42]], centers: [[28, 42], [32, 42]] },
  { sink: { shape: 'rectangle', radius: 0, height: 5 },
    points: [[20, 41], [20, 36], [40, 36], [40, 41]], centers: [] },
  { sink: { mount: 'undermount' } },
  { sink: { mount: 'drop_in' } },
] }])('places vessel front silhouettes and omits other mounts from elevations (PL3)', ({ cases }) => {
  const settings = { ...DEFAULT_SETTINGS };
  for (const { sink, points, centers } of cases) {
    const design = syncRoom(room({ name: 'Kitchen', walls: [wall({ runs: [run({
      width: 60, autoCount: false, top: 'wood', items: [{ ...auto('C'), purpose: 'sink',
        sink: { mount: 'vessel', width: 20, depth: 16, ...sink },
        face: { type: 'door', size: null } }],
    })] })] }), settings);
    const view = resolveWall(design, design.walls[0]);
    const [placed] = runSinks(design, view, view.runs[0], settings);
    expect(placed).toMatchObject({ u: 30, zTop: 36, vFront: 22.625, vBack: 6.625 });
    if (!points) {
      expect(placed).not.toHaveProperty('elevation');
      const drawing = faceDrawing(design, design.walls[0], 'front', settings);
      expect(drawing.parts.filter(({ kind }) => kind === 'fixture')).toEqual([]);
      expect(drawing.shapes.filter(({ kind }) => kind === 'fixture')).toEqual([]);
      continue;
    }
    const geometry = vesselOutline(placed.sink);
    expect(isProfileGeometry(geometry)).toBe(true);
    expect(geometry.loops).toHaveLength(1);
    expect(geometry.loops[0].closed).toBe(true);
    expect(geometry.loops[0].segs.filter(({ type }) => type === 'arc')
      .map(({ center: [x, z] }) => [placed.u + x, placed.zTop + z])).toEqual(centers);
    expect(placed.elevation).toMatchObject({
      bounds: { x: 30 - placed.sink.width / 2, z: 36, width: placed.sink.width, height: sink.height },
      front: 22.625, back: 6.625,
    });
    expect(placed.elevation.outlines).toHaveLength(1);
    const [{ closed, outline }] = placed.elevation.outlines;
    expect(closed).toBe(true);
    expect(outline.map(([x, z]) => [x, z])).toEqual(points);
    const arcs = loopArcs(outline);
    expect(arcs).toHaveLength(centers.length);
    arcs.forEach(({ center, bulge }, i) => {
      // Exported bulges are rounded to six decimals by the shared outline converter.
      expect(center[0]).toBeCloseTo(centers[i][0], 4);
      expect(center[1]).toBeCloseTo(centers[i][1], 4);
      expect(bulge).toBeCloseTo(Math.tan(Math.PI / 8), 6);
    });
  }
});

it.each([{
  rooms: [
    ['Master Bath', 'bath'], ['Powder Room', 'bath'], ['Hall Vanity', 'bath'], ['WC', 'bath'],
    ['Kitchen', 'kitchen'], ['Wet Bar', 'kitchen'], ['Lavender Pantry', 'kitchen'], ['', 'kitchen'],
    ['PEDESTAL', 'bath'], ['Lavatory', 'bath'], ['Ensuite', 'bath'], ['En Suite', 'bath'],
    ['Restroom', 'bath'], ['Guest lav', 'bath'], ['Laundry', 'kitchen'],
  ],
  sinks: [
    [{}, 'bath', 24, { shape: 'oval', width: 19, depth: 16, setback: 3 }],
    [{}, 'bath', 18, { shape: 'oval', width: 14, depth: 16 }],
    [{}, 'kitchen', 36, { shape: 'rectangle', width: 30, depth: 18, radius: 1 }],
    [{}, 'kitchen', 42, { shape: 'rectangle', width: 33, depth: 18, radius: 1 }],
    [{}, 'kitchen', 12, { shape: 'rectangle', width: 8, depth: 18, radius: 1 }],
    [{ shape: 'round' }, 'kitchen', 36, { shape: 'round', width: 18, depth: 18 }],
    [{ shape: 'rectangle', width: 25 }, 'bath', 24,
      { shape: 'rectangle', width: 25, depth: 16, radius: 1 }],
    [{ shape: 'round', depth: 30 }, 'bath', 24, { width: 16, depth: 16 }],
    [{ shape: 'round', width: 22, depth: 30 }, 'kitchen', 42, { width: 22, depth: 22 }],
    [{ mount: 'vessel' }, 'bath', 24, { mount: 'vessel', height: 5 }],
    [{ width: 28, radius: 0, setback: 0, mount: 'vessel', height: 6, offset: -2 }, 'kitchen', 42,
      { width: 28, radius: 0, setback: 0, mount: 'vessel', height: 6, offset: -2 }],
  ],
}])('resolves room defaults and explicit sink overrides (PL2.1)', ({ rooms, sinks }) => {
  for (const [name, kind] of rooms) expect(sinkRoomKind(name)).toBe(kind);
  for (const [stored, kind, width, expected] of sinks) {
    expect(resolveSink(stored, kind, width)).toMatchObject({ offset: 0, ...expected });
  }
  expect(sinkDefaults('bath', 10)).toMatchObject({ width: 8, mount: 'undermount', drainDiameter: 1.75 });
  expect(sinkDefaults('kitchen', 36)).toMatchObject({ mount: 'undermount', setback: 3, drainDiameter: 3.5 });
});

it('draws a true elliptical bowl with 72 straight segments (PL2.1)', () => {
  const geometry = sinkOutline({ shape: 'oval', width: 20, depth: 16 });
  expect(isProfileGeometry(geometry)).toBe(true);
  expect(geometry.loops).toHaveLength(1);
  expect(geometry.loops[0].closed).toBe(true);
  const segments = geometry.loops[0].segs;
  expect(segments).toHaveLength(72);
  expect(segments.every(({ type }) => type === 'line')).toBe(true);
  for (const [k, [x, y]] of [[0, [10, 0]], [18, [0, 8]], [36, [-10, 0]], [54, [0, -8]],
    [9, [7.071068, 5.656854]]]) {
    const point = geometry.points[segments[k].from];
    expect(point[0]).toBeCloseTo(x, 6);
    expect(point[1]).toBeCloseTo(y, 6);
  }
  expect(sinkOutline({ shape: 'oval', width: 16, depth: 16 }))
    .toEqual(sinkOutline({ shape: 'round', width: 16, depth: 16 }));
});

// Decode placed bulges independently so the placement test checks both reflection and arc centres.
function loopArcs(points) {
  return points.flatMap(([x, y, bulge], i) => {
    if (!bulge) return [];
    const [tx, ty] = points[(i + 1) % points.length];
    const offset = (1 - bulge * bulge) / (4 * bulge);
    return [{ center: [(x + tx) / 2 - (ty - y) * offset, (y + ty) / 2 + (tx - x) * offset], bulge }];
  });
}

it('places cell sinks with room drains, spans and support warnings (PL2.1)', () => {
  const settings = { ...DEFAULT_SETTINGS };
  const design = syncRoom(room({ name: 'Kitchen', walls: [wall({ runs: [run({
    width: 60, autoCount: false, top: 'wood',
    items: [{ ...auto('C'), purpose: 'sink', face: { type: 'door', size: null } }],
  })] })] }), settings);
  const view = resolveWall(design, design.walls[0]);
  const support = view.runs[0];
  const cabinet = runScene(design, view, support, settings).cells.pieces.find(({ id }) => id === 'C');
  const u = cabinet.x + cabinet.width / 2;
  for (const [name, shape, width, depth, vBack, drainRadius, drainY] of [
    ['Kitchen', 'rectangle', Math.min(cabinet.width - 6, 33), 18, 4.625, 1.75, 11.625],
    ['Master Bath', 'oval', 19, 16, 6.625, 0.875, 12.625],
  ]) {
    const placed = runSinks({ ...design, name }, view, support, settings);
    expect(placed).toHaveLength(1);
    expect(placed.warnings).toEqual([]);
    expect(placed[0]).toMatchObject({ id: 'sink:C', cellId: 'C', covers: [],
      sink: { shape, width, depth, setback: 3, mount: 'undermount', ...(shape === 'rectangle' ? { radius: 1 } : {}) },
      runId: support.id, u, vFront: 22.625, vBack, zTop: 36, plan: { top: 36 } });
    expect(placed[0].plan.loops).toHaveLength(2);
    expect(placed[0].plan.loops.every(({ closed }) => closed)).toBe(true);
    const drain = placed[0].plan.loops[1].points;
    const arcs = loopArcs(drain);
    expect(arcs).toHaveLength(2);
    for (const { center, bulge } of arcs) {
      expect(center[0]).toBeCloseTo(u, 6);
      expect(center[1]).toBeCloseTo(drainY, 6);
      expect(bulge).toBe(-1);
    }
    for (const [x, y] of drain) expect(Math.hypot(x - u, y - drainY)).toBeCloseTo(drainRadius, 6);
  }

  for (const mount of ['drop_in', 'vessel']) {
    const mounted = structuredClone(support);
    gridLeaves(mounted.grid).find(({ id }) => id === 'C').sink = { mount, offset: 2, setback: 4 };
    const [placed] = runSinks(design, view, mounted, settings);
    expect(placed).toMatchObject({ u: u + 2, vFront: 21.625, zTop: 36,
      plan: { top: mount === 'vessel' ? 41 : 36 } });
    expect(placed.plan.loops).toHaveLength(2);
  }

  const pair = syncRoom(room({ name: 'Kitchen', walls: [wall({ runs: [run({
    width: 60, autoCount: false, top: 'wood',
    items: [
      { ...auto('A'), purpose: 'sink', sink: { spanTo: 'B' }, face: { type: 'door', size: null } },
      { ...auto('B'), purpose: 'sink', face: { type: 'door', size: null } },
    ],
  })] })] }), settings);
  const pairView = resolveWall(pair, pair.walls[0]);
  const pairRun = pairView.runs[0];
  const pieces = runScene(pair, pairView, pairRun, settings).cells.pieces;
  const a = pieces.find(({ id }) => id === 'A');
  const b = pieces.find(({ id }) => id === 'B');
  const spanWidth = b.x + b.width - a.x;
  const spanCentre = (a.x + b.x + b.width) / 2;
  const span = runSinks(pair, pairView, pairRun, settings);
  expect(span).toHaveLength(1);
  expect(span.warnings).toEqual([]);
  expect(span[0]).toMatchObject({ id: 'sink:A', cellId: 'A', covers: ['B'], u: spanCentre,
    sink: { shape: 'rectangle', width: Math.max(8, Math.min(spanWidth - 6, 33)), depth: 18 } });

  const reciprocal = structuredClone(pairRun);
  gridLeaves(reciprocal.grid).find(({ id }) => id === 'B').sink = { spanTo: 'A' };
  expect(runSinks(pair, pairView, reciprocal, settings)).toEqual(span);
  const missing = structuredClone(pairRun);
  gridLeaves(missing.grid).find(({ id }) => id === 'A').sink = { spanTo: 'gone' };
  const separate = runSinks(pair, pairView, missing, settings);
  expect(separate).toHaveLength(2);
  expect(separate.map(({ id, covers, u }) => ({ id, covers, u }))).toEqual([
    { id: 'sink:A', covers: [], u: a.x + a.width / 2 },
    { id: 'sink:B', covers: [], u: b.x + b.width / 2 },
  ]);
  expect(separate.warnings).toEqual([{ code: 'sink-span-missing', cellId: 'A', runId: pairRun.id,
    message: "This sink spans to a cell that isn't a sink." }]);
  const noTop = runSinks(pair, pairView, { ...pairRun, top: 'none' }, settings);
  expect(noTop).toHaveLength(0);
  expect(noTop.warnings).toEqual(['A', 'B'].map((cellId) => ({
    code: 'sink-no-countertop', cellId, runId: pairRun.id,
    message: "This run has no countertop, so its sinks aren't drawn.",
  })));

  const nested = syncRoom(room({ name: 'Kitchen', walls: [wall({ runs: [run({
    width: 90, autoCount: false, top: 'wood', items: [
      { ...auto('A'), purpose: 'sink', sink: { spanTo: 'B' } },
      { ...auto('middle'), grid: {
        id: 'inner', cols: [{ id: 'inner-col', size: null, sizeMode: 'auto' }],
        rows: [{ id: 'inner-row', size: null, sizeMode: 'auto' }],
        cells: [{ col: 0, row: 0, colSpan: 1, rowSpan: 1,
          node: { id: 'open', kind: 'void', purpose: 'sink', sink: { spanTo: 'gone' } } }],
      } },
      { ...auto('B'), purpose: 'sink' },
    ],
  })] })] }), settings);
  const nestedView = resolveWall(nested, nested.walls[0]);
  const nestedRun = nestedView.runs[0];
  const covered = runSinks(nested, nestedView, nestedRun, settings);
  expect(covered).toHaveLength(1);
  expect(covered[0]).toMatchObject({ id: 'sink:A', covers: ['open', 'B'] });
  expect(covered.warnings).toEqual([]);
  const ownOpen = structuredClone(nestedRun);
  gridLeaves(ownOpen.grid).find(({ id }) => id === 'A').sink = undefined;
  gridLeaves(ownOpen.grid).find(({ id }) => id === 'open').sink = undefined;
  expect(runSinks(nested, nestedView, ownOpen, settings).map(({ cellId }) => cellId)).toEqual(['A', 'open', 'B']);
});
