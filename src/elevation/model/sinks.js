import { gridLeaves } from './grid.js';
import { shapeView } from './libraryShapes.js';
import { resolveProfile } from './profile.js';
import { runScene } from './runScene.js';
import { runSections } from './runSections.js';
import { shapeOutlines, transformOutline } from './sectionProfileOutline.js';
import { isCountertop, runTop } from './tops.js';

export const SINK_BATH_WORDS = [
  'bath', 'vanity', 'powder', 'pedestal', 'lavatory', 'ensuite', 'en suite', 'restroom', 'lav', 'wc',
];
const BATH_PATTERN = new RegExp(SINK_BATH_WORDS
  .map((word) => ['lav', 'wc'].includes(word) ? `\\b${word}\\b` : word).join('|'), 'i');

export function sinkRoomKind(name) {
  return BATH_PATTERN.test(name ?? '') ? 'bath' : 'kitchen';
}

/** Defaults follow the current room name and the cell's (or span's) resolved width. */
export function sinkDefaults(kind, w) {
  const bath = kind === 'bath';
  return {
    shape: bath ? 'oval' : 'rectangle',
    width: bath ? (w < 23 ? Math.max(w - 4, 8) : 19) : Math.max(8, Math.min(w - 6, 33)),
    depth: bath ? 16 : 18,
    ...(!bath ? { radius: 1 } : {}),
    mount: 'undermount', setback: 3,
    drainDiameter: bath ? 1.75 : 3.5,
  };
}

/** Only explicit overrides stick when a room is renamed or its support is resized. */
export function resolveSink(stored, kind, w) {
  const defaults = sinkDefaults(kind, w);
  const sink = { ...defaults, ...stored, offset: stored.offset ?? 0 };
  if (sink.shape === 'rectangle') sink.radius ??= 1;
  if (sink.shape === 'round') {
    sink.width = stored.width ?? defaults.depth;
    sink.depth = sink.width;
  }
  if (sink.mount === 'vessel') sink.height ??= 5;
  return sink;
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
  return profileLoop(Array.from({ length: 72 }, (_, k) => {
    const theta = 2 * Math.PI * k / 72;
    return { point: [a * Math.cos(theta), b * Math.sin(theta)] };
  }));
}

/** Vessel front silhouette, x right from its centre and z up from the top surface. */
export function vesselOutline(sink) {
  const a = sink.width / 2;
  const h = sink.height ?? 5;
  const rc = sink.shape === 'rectangle'
    ? Math.max(0, Math.min(sink.radius ?? 0, a, sink.depth / 2, h))
    : Math.min(h, a);
  if (rc === 0) return profileLoop([
    { point: [-a, h] }, { point: [-a, 0] }, { point: [a, 0] }, { point: [a, h] },
  ]);
  return profileLoop([
    { point: [-a, h] },
    { point: [-a, rc], center: [-a + rc, rc] },
    { point: [-a + rc, 0] },
    { point: [a - rc, 0], center: [a - rc, rc] },
    { point: [a, rc] },
    { point: [a, h] },
  ]);
}

const WARNING_TEXT = {
  'sink-span-missing': "This sink spans to a cell that isn't a sink.",
  'sink-no-countertop': "This run has no countertop, so its sinks aren't drawn.",
  'faucet-shape-missing': "A faucet's shape is missing from the library.",
};

function placeFaucet(shape, faucet, id, u, vBack, zTop) {
  const b = shape.box;
  const uF = u + (faucet.offset ?? 0);
  const vF = faucet.mount === 'wall' ? 0 : vBack - (faucet.behind ?? 2);
  const zF = zTop + (faucet.mount === 'wall' ? faucet.height ?? 10 : 0);
  return {
    id: `${id}:faucet`, shapeName: shape.name,
    plan: {
      top: zF + b.z + b.h,
      loops: shapeOutlines(shapeView(shape, 'plan')).map(({ closed, outline }) => ({
        closed, points: transformOutline(outline, ([x, y]) => [uF + x, vF - y], true),
      })),
    },
    elevation: {
      bounds: { x: uF + b.x, z: zF + b.z, width: b.w, height: b.h },
      front: vF - b.y, back: vF - (b.y + b.d),
      outlines: shapeOutlines(shapeView(shape, 'front')).map(({ closed, outline }) => ({
        closed, outline: transformOutline(outline, ([x, z]) => [uF + x, zF + z]),
      })),
    },
  };
}

/** Place one bowl and drain per Sink cell, with spanning cells covering their neighbours. */
export function runSinks(room, wall, run, settings) {
  const placed = Object.assign([], { warnings: [] });
  const leaves = gridLeaves(run.grid).filter((leaf) => leaf.purpose === 'sink');
  if (!leaves.length) return placed;
  const pieces = new Map(runScene(room, wall, run, settings).cells.pieces.map((piece) => [piece.id, piece]));
  const cells = leaves.map((leaf) => ({ leaf, piece: pieces.get(leaf.id) }))
    .filter(({ piece }) => piece).sort((a, b) => a.piece.x - b.piece.x);
  const byId = new Map(cells.map((cell) => [cell.leaf.id, cell]));
  const warn = (code, cellId) => placed.warnings.push({ code, cellId, runId: run.id, message: WARNING_TEXT[code] });
  const profile = resolveProfile(settings, room, wall);
  if (!isCountertop(runTop(wall, run, profile).kind)) {
    cells.forEach(({ leaf }) => warn('sink-no-countertop', leaf.id));
    return placed;
  }
  const covered = new Set();
  const spans = new Map();
  for (const { leaf, piece } of cells) {
    if (covered.has(leaf.id) || !leaf.sink?.spanTo) continue;
    const target = byId.get(leaf.sink.spanTo);
    if (!target) continue;
    const left = Math.min(piece.x, target.piece.x);
    const right = Math.max(piece.x + piece.width, target.piece.x + target.piece.width);
    const covers = cells.filter((cell) => {
      const centre = cell.piece.x + cell.piece.width / 2;
      return cell.leaf.id !== leaf.id && centre >= left && centre <= right;
    }).map((cell) => cell.leaf.id);
    covers.forEach((id) => covered.add(id));
    spans.set(leaf.id, { left, right, covers });
  }
  const top = runSections(room, wall, run, settings).find(({ piece }) => piece === 'countertop');
  const zTop = top.z + top.height;
  const kind = sinkRoomKind(room.name);
  for (const { leaf, piece } of cells) {
    if (covered.has(leaf.id)) continue;
    if (leaf.sink?.spanTo && !byId.has(leaf.sink.spanTo)) warn('sink-span-missing', leaf.id);
    const { left, right, covers } = spans.get(leaf.id)
      ?? { left: piece.x, right: piece.x + piece.width, covers: [] };
    const sink = resolveSink(leaf.sink ?? {}, kind, right - left);
    const u = (left + right) / 2 + sink.offset;
    const vFront = top.front - sink.setback;
    const vBack = vFront - sink.depth;
    const vCentre = vFront - sink.depth / 2;
    const faucetShape = sink.faucet && settings.shapes?.find(({ id }) => id === sink.faucet.shapeId);
    if (sink.faucet && !faucetShape) warn('faucet-shape-missing', leaf.id);
    placed.push({
      id: `sink:${leaf.id}`, cellId: leaf.id, covers,
      sink, runId: run.id, u, vFront, vBack, zTop,
      ...(faucetShape ? { faucet: placeFaucet(faucetShape, sink.faucet, `sink:${leaf.id}`, u, vBack, zTop) } : {}),
      ...(sink.mount === 'vessel' ? { elevation: {
        bounds: { x: u - sink.width / 2, z: zTop, width: sink.width, height: sink.height ?? 5 },
        front: vFront, back: vBack,
        outlines: shapeOutlines(vesselOutline(sink)).map(({ closed, outline }) => ({
          closed, outline: transformOutline(outline, ([x, z]) => [u + x, zTop + z]),
        })),
      } } : {}),
      plan: {
        top: zTop + (sink.mount === 'vessel' ? sink.height ?? 0 : 0),
        loops: [
          { geometry: sinkOutline(sink), back: 0 },
          { geometry: circle(sink.drainDiameter / 2), back: 2 },
        ].flatMap(({ geometry, back }) => shapeOutlines(geometry).map(({ closed, outline }) => ({
          closed, points: transformOutline(outline, ([x, y]) => [u + x, vCentre - y - back], true),
        }))),
      },
    });
  }
  return placed;
}
