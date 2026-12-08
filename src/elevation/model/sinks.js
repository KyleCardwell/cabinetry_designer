import { resolveProfile } from './profile.js';
import { runScene } from './runScene.js';
import { runSections } from './runSections.js';
import { shapeOutlines, transformOutline } from './sectionProfileOutline.js';
import { isCountertop, runTop } from './tops.js';

/** A sink follows the span of its cells, or a dimension from either end of the run. */
export function sinkCentre(sink, run, pieces) {
  const offset = sink.offset ?? 0;
  if (sink.at) {
    return { u: (sink.at.from === 'left' ? run.x + sink.at.x : run.x + run.width - sink.at.x) + offset };
  }
  const a = pieces.find(({ id }) => id === sink.from);
  const b = pieces.find(({ id }) => id === sink.to);
  if (!a || !b) return { warning: 'sink-orphaned' };
  return { u: (Math.min(a.x, b.x) + Math.max(a.x + a.width, b.x + b.width)) / 2 + offset };
}

// Each vertex carries the centre of its outgoing arc, or no centre for a straight side.
function profileLoop(vertices) {
  const kept = vertices.filter(({ point, center }, i) => {
    const next = vertices[(i + 1) % vertices.length].point;
    return center || point[0] !== next[0] || point[1] !== next[1];
  });
  return {
    units: 'in',
    points: Object.fromEntries(kept.map(({ point }, i) => [`p${i}`, point])),
    loops: [{ id: 'sink', closed: true, segs: kept.map(({ center }, i) => ({
      type: center ? 'arc' : 'line', from: `p${i}`, to: `p${(i + 1) % kept.length}`,
      ...(center ? { center, ccw: true } : {}),
    })) }],
  };
}

function circle(radius) {
  return profileLoop([
    { point: [radius, 0], center: [0, 0] },
    { point: [-radius, 0], center: [0, 0] },
  ]);
}

/** Bowl outline centred at the origin, x right and y toward the wall. */
export function sinkOutline(sink) {
  const a = sink.width / 2;
  const b = sink.depth / 2;
  if (sink.shape === 'round') return circle(a);
  if (sink.shape === 'rectangle') {
    const r = Math.max(0, Math.min(sink.radius ?? 0, a, b));
    if (r === 0) return profileLoop([
      { point: [-a, -b] }, { point: [a, -b] }, { point: [a, b] }, { point: [-a, b] },
    ]);
    return profileLoop([
      { point: [-a + r, -b] },
      { point: [a - r, -b], center: [a - r, -b + r] },
      { point: [a, -b + r] },
      { point: [a, b - r], center: [a - r, b - r] },
      { point: [a - r, b] },
      { point: [-a + r, b], center: [-a + r, b - r] },
      { point: [-a, b - r] },
      { point: [-a, -b + r], center: [-a + r, -b + r] },
    ]);
  }
  if (a === b) return circle(a);
  const p = Math.max(a, b);
  const q = Math.min(a, b);
  const re = q * q / p;
  const rs = ((p - re) ** 2 + q * q - re * re) / (2 * (q - re));
  const end = p - re;
  const side = rs - q;
  const distance = Math.hypot(end, side);
  const tx = rs * end / distance;
  const ty = -side + rs * side / distance;
  // Rotate the wide oval through 90 degrees for a sink whose long axis is y.
  const orient = ([x, y]) => a > b ? [x, y] : [-y, x];
  return profileLoop([
    { point: [tx, -ty], center: [end, 0] },
    { point: [tx, ty], center: [0, -side] },
    { point: [-tx, ty], center: [-end, 0] },
    { point: [-tx, -ty], center: [0, side] },
  ].map(({ point, center }) => ({ point: orient(point), center: orient(center) })));
}

const WARNING_TEXT = {
  'sink-orphaned': "A sink's cabinet is missing.",
  'sink-no-countertop': 'This run has no countertop for its sinks.',
};

/** Placed plan loops and warnings for sinks skipped because their support is missing. */
export function runSinks(room, wall, run, settings) {
  const placed = Object.assign([], { warnings: [] });
  if (!run.sinks?.length) return placed;
  const warn = (code, sink) => placed.warnings.push({ code, sinkId: sink.id, runId: run.id, message: WARNING_TEXT[code] });
  const profile = resolveProfile(settings, room, wall);
  if (!isCountertop(runTop(wall, run, profile).kind)) {
    run.sinks.forEach((sink) => warn('sink-no-countertop', sink));
    return placed;
  }
  const top = runSections(room, wall, run, settings).find(({ piece }) => piece === 'countertop');
  const zTop = top.z + top.height;
  const pieces = runScene(room, wall, run, settings).cells.pieces;
  for (const sink of run.sinks) {
    const { u, warning } = sinkCentre(sink, run, pieces);
    if (warning) {
      warn(warning, sink);
      continue;
    }
    const vFront = top.front - sink.setback;
    const vCentre = vFront - sink.depth / 2;
    placed.push({
      sink, runId: run.id, u, vFront, vBack: vFront - sink.depth, zTop,
      plan: {
        top: zTop + (sink.mount === 'vessel' ? sink.height ?? 0 : 0),
        loops: shapeOutlines(sinkOutline(sink)).map(({ closed, outline }) => ({
          closed, points: transformOutline(outline, ([x, y]) => [u + x, vCentre - y], true),
        })),
      },
    });
  }
  return placed;
}
