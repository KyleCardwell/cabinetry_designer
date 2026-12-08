import { expect, it } from 'vitest';
import { DEFAULT_SETTINGS, runScene, runSinks, shapeOutlines, sinkCentre, sinkOutline } from '../index.js';
import { resolveWall, syncRoom } from '../room.js';
import { isProfileGeometry } from '../sectionProfiles.js';
import { outlineBounds } from '../sectionProfileOutline.js';
import { auto, room, run, wall } from '../../../test/builders.js';

it.each([{
  cases: [
    [{ from: 'c2', to: 'c2' }, { u: 42.75 }],
    [{ from: 'c1', to: 'c2' }, { u: 27.75 }],
    [{ from: 'c2', to: 'c2', offset: -1.5 }, { u: 41.25 }],
    [{ at: { from: 'right', x: 12 } }, { u: 46 }],
    [{ from: 'gone', to: 'c2' }, { warning: 'sink-orphaned' }],
  ],
}])('centres sinks over cell spans or from a run end and flags missing cells (PL2)', ({ cases }) => {
  const support = run({ x: 10, width: 48 });
  const pieces = [{ id: 'c1', x: 0.75, width: 30 }, { id: 'c2', x: 30.75, width: 24 }];
  for (const [sink, expected] of cases) expect(sinkCentre(sink, support, pieces)).toEqual(expected);
});

function expectPoints(actual, expected, tolerance = 1e-6) {
  expect(actual).toHaveLength(expected.length);
  // Compare without depending on where the closed loop starts or which way it is traced.
  for (const [x, y] of expected) {
    expect(actual.some(([ax, ay]) => Math.abs(ax - x) < tolerance && Math.abs(ay - y) < tolerance)).toBe(true);
  }
}

it.each([{
  cases: [
    { shape: 'rectangle', width: 20, depth: 16, radius: 2,
      centres: [[8, -6], [8, 6], [-8, 6], [-8, -6]], radii: [2, 2, 2, 2], lines: 4,
      points: [[-8, -8], [8, -8], [10, -6], [10, 6], [8, 8], [-8, 8], [-10, 6], [-10, -6]] },
    ...[8, 12].map((radius) => ({ shape: 'rectangle', width: 20, depth: 16, radius,
      centres: [[2, 0], [2, 0], [-2, 0], [-2, 0]], radii: [8, 8, 8, 8], lines: 2,
      points: [[-2, -8], [2, -8], [10, 0], [2, 8], [-2, 8], [-10, 0]],
      sides: [[[-2, -8], [2, -8]], [[2, 8], [-2, 8]]] })),
    { shape: 'oval', width: 20, depth: 16,
      centres: [[3.6, 0], [0, -3.25], [-3.6, 0], [0, 3.25]], radii: [6.4, 11.25, 6.4, 11.25], lines: 0,
      points: [[8.350515, -4.288660], [8.350515, 4.288660], [-8.350515, 4.288660], [-8.350515, -4.288660]] },
    { shape: 'oval', width: 16, depth: 20,
      centres: [[0, 3.6], [3.25, 0], [0, -3.6], [-3.25, 0]], radii: [6.4, 11.25, 6.4, 11.25], lines: 0,
      points: [[4.288660, 8.350515], [-4.288660, 8.350515], [-4.288660, -8.350515], [4.288660, -8.350515]] },
    { shape: 'round', width: 16, depth: 16,
      centres: [[0, 0], [0, 0]], radii: [8, 8], lines: 0, points: [[8, 0], [-8, 0]] },
    { shape: 'oval', width: 16, depth: 16,
      centres: [[0, 0], [0, 0]], radii: [8, 8], lines: 0, points: [[8, 0], [-8, 0]] },
    { shape: 'rectangle', width: 20, depth: 16,
      centres: [], radii: [], lines: 4, points: [[-10, -8], [10, -8], [10, 8], [-10, 8]] },
  ],
}])('draws rounded rectangles, clamped racetracks, four-centre ovals and circles (PL2)', ({ cases }) => {
  for (const { centres, radii, lines, points, sides, ...sink } of cases) {
    const geometry = sinkOutline(sink);
    expect(isProfileGeometry(geometry)).toBe(true);
    expect(geometry.loops).toHaveLength(1);
    expect(geometry.loops[0].closed).toBe(true);
    const arcs = geometry.loops[0].segs.filter(({ type }) => type === 'arc');
    const straight = geometry.loops[0].segs.filter(({ type }) => type === 'line');
    expectPoints(arcs.map(({ center }) => center), centres);
    expectPoints(Object.values(geometry.points), points);
    expect(straight).toHaveLength(lines);
    arcs.forEach(({ from, to, center, ccw }, i) => {
      for (const id of [from, to]) {
        const point = geometry.points[id];
        expect(Math.hypot(point[0] - center[0], point[1] - center[1])).toBeCloseTo(radii[i], 6);
      }
      expect(ccw).toBe(true);
    });
    if (sides) expect(straight.map(({ from, to }) => [geometry.points[from], geometry.points[to]])).toEqual(sides);
    const bounds = outlineBounds(shapeOutlines(geometry)[0].outline);
    // Outlines store bulges rounded to six decimals, so recovered extremes have that rounding error.
    for (const [key, value] of Object.entries({
      minX: -sink.width / 2, maxX: sink.width / 2, minY: -sink.depth / 2, maxY: sink.depth / 2,
    })) expect(bounds[key]).toBeCloseTo(value, 5);
  }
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

it('places sinks behind the countertop front and warns when their support is missing (PL2)', () => {
  const settings = { ...DEFAULT_SETTINGS };
  const sink = { id: 'sink', shape: 'rectangle', width: 20, depth: 16, radius: 2,
    mount: 'undermount', setback: 3, from: 'C', to: 'C' };
  const design = syncRoom(room({ walls: [wall({ runs: [run({
    width: 60, autoCount: false, top: 'wood', sinks: [sink],
    items: [{ ...auto('C'), face: { type: 'door', size: null } }],
  })] })] }), settings);
  const view = resolveWall(design, design.walls[0]);
  const support = view.runs[0];
  const cabinet = runScene(design, view, support, settings).cells.pieces.find(({ id }) => id === 'C');
  const u = cabinet.x + cabinet.width / 2;
  const placed = runSinks(design, view, support, settings);
  expect(placed).toHaveLength(1);
  expect(placed.warnings).toEqual([]);
  expect(placed[0]).toMatchObject({ sink, runId: support.id, u, vFront: 22.625, vBack: 6.625,
    zTop: 36, plan: { top: 36 } });
  expect(placed[0].plan.loops).toHaveLength(1);
  expect(placed[0].plan.loops[0].closed).toBe(true);
  const arcs = loopArcs(placed[0].plan.loops[0].points);
  expectPoints(arcs.map(({ center }) => center),
    [[u - 8, 20.625], [u + 8, 20.625], [u - 8, 8.625], [u + 8, 8.625]], 1e-5);
  expect(arcs.every(({ bulge }) => bulge < 0)).toBe(true);

  const noTop = runSinks(design, view, { ...support, top: 'none' }, settings);
  expect(noTop).toHaveLength(0);
  expect(noTop.warnings).toEqual([{ code: 'sink-no-countertop', sinkId: sink.id, runId: support.id,
    message: 'This run has no countertop for its sinks.' }]);
  const orphan = runSinks(design, view, { ...support, sinks: [{ ...sink, from: 'gone' }] }, settings);
  expect(orphan).toHaveLength(0);
  expect(orphan.warnings).toEqual([{ code: 'sink-orphaned', sinkId: sink.id, runId: support.id,
    message: "A sink's cabinet is missing." }]);
  const [vessel] = runSinks(design, view, { ...support, sinks: [{ ...sink, mount: 'vessel', height: 5 }] }, settings);
  expect(vessel.zTop).toBe(36);
  expect(vessel.plan.top).toBe(41);
});
