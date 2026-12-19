import { legPanelDetail, placePanelDetail } from './doorDetails.js';
import { furnitureBasePast, runBaseProfile } from './furnitureBase.js';
import { runLegFills } from './legFills.js';
import { legRoom } from './legRoom.js';
import { legShapeOf, runLegs } from './legs.js';
import { resolveShape, shapeView } from './libraryShapes.js';
import { shapeOutlines, transformOutline } from './sectionProfileOutline.js';
import { runSinks, vesselOutline } from './sinks.js';

const BODY = new Set(['box', 'faces', 'panel', 'toe_kick']);
const FLOOR_GAP = 1 / 64;

/** Side/left library geometry in placed depth and height, shared by legs and fixtures (EV4). */
export function placeEndShape(shape, { side, mirror = false, mirrorDepth = false, front, z }, xOf) {
  const { box } = shape;
  const view = (side === 'left') !== mirror ? 'left' : 'side';
  const toDepth = (y) => front - (mirrorDepth ? box.y + box.d - y : y - box.y);
  const toView = ([y, pz]) => [xOf(toDepth(y)), z + pz - box.z];
  const mirrored = (xOf(1) > xOf(0)) !== mirrorDepth;
  return shapeOutlines(shapeView(shape, view)).map(({ closed, outline }) => ({
    closed, points: transformOutline(outline, toView, mirrored),
  }));
}

/** All legs and fills belonging to the runs this view shows, including hand and wall end legs. */
export function endRunLegs(room, wall, run, side, settings) {
  const legs = runLegs(room, wall, run, settings);
  const fills = runLegFills(room, wall, run, settings);
  const atEnd = legs.filter(({ leg }) => leg.from === side);
  return { legs, fills, atEnd, floorLegs: atEnd.filter(({ bounds }) => bounds.z <= 1e-6) };
}

/** Near edges in the run's own face coordinates; panel/leg/filler edges remain their own (EV4). */
export function legEndEdges(room, settings, entry, piece, own, edges) {
  const { run, view, side, atEnd, floorLegs } = entry;
  if (!BODY.has(piece.piece) && piece.piece !== 'furniture_base') return edges;
  if (!atEnd.length && !own) return edges;
  const sign = side === 'left' ? -1 : 1;
  const near = (bounds) => sign * (side === 'left' ? bounds.x : bounds.x + bounds.width);
  const inner = own ? (side === 'left' ? own.x + own.width : own.x) : null;
  const box = inner ?? (side === 'left' ? run.x + legRoom(run, settings).left
    : run.x + run.width - legRoom(run, settings).right);
  let front;
  if (BODY.has(piece.piece) && (atEnd.length || (inner !== null && piece.piece !== 'toe_kick'))) {
    front = sign * box;
  } else if (piece.piece === 'furniture_base' && floorLegs.length) {
    front = (own ? near(own) : sign * box) + furnitureBasePast(runBaseProfile(room, view, run, settings));
  }
  if (front === undefined) return edges;
  if (floorLegs.length) front = Math.min(front, ...floorLegs.map(({ bounds }) => near(bounds) - FLOOR_GAP));
  return side === 'left' ? [-front, edges[1]] : [edges[0], front];
}

/** A placed item's along-wall bounds become front/back distances in the reference face. */
function itemEdges(bounds, sOf, fromLeft) {
  const edges = [bounds.x, bounds.x + bounds.width].map(sOf).map((s) => (fromLeft ? -s : s) || 0);
  return { front: Math.max(...edges), back: Math.min(...edges) };
}

/** Cabinet-mounted plumbing only: faucets and the vessels that stand above the countertop. */
export function endRunFixtures(room, wall, run, settings) {
  return runSinks(room, wall, run, settings).flatMap(({ id, sink, elevation, faucet }) => [
    ...(elevation ? [{ id, ...elevation, sink }] : []),
    ...(faucet ? [{ id: faucet.id, ...faucet.elevation,
      shape: settings.shapes.find(({ id }) => id === sink.faucet.shapeId) }] : []),
  ]);
}

/** Plumbing bounds and outlines projected through the same depth axis as every other end-view part. */
export function endFixtureParts(entry, { key, xOf, sOf, fromLeft }) {
  const { run, side, fixtures } = entry;
  const parts = [];
  const shapes = [];
  for (const { id, bounds, back, front, shape, sink } of fixtures) {
    const xs = [back, front].map(xOf);
    const part = { id: `${key}:${id}`, kind: 'fixture', runId: run.id,
      x: Math.min(...xs), width: Math.abs(xs[1] - xs[0]), z: bounds.z, height: bounds.height,
      ...itemEdges(bounds, sOf, fromLeft), coversBoxEdges: false, opaque: false,
      openEdges: ['left', 'right', 'top', 'bottom'] };
    parts.push(part);
    const loops = shape ? placeEndShape(shape, { side, front, z: bounds.z }, xOf)
      : shapeOutlines(vesselOutline({ ...sink, width: sink.depth })).map(({ closed, outline }) => ({
        closed, points: transformOutline(outline,
          ([y, z]) => [xOf((back + front) / 2 - y), bounds.z + z], xOf(1) > xOf(0)),
      }));
    shapes.push({ partId: part.id, kind: 'fixture', depth: 0, loops });
  }
  return { parts, shapes };
}

/** Legs and their panel/filler parts; panel returns are hidden by the panel. */
export function endLegParts(room, settings, entry, { key, xOf, sOf, fromLeft }) {
  const { view, run, side, legs, fills } = entry;
  const parts = [];
  const shapes = [];
  const add = (id, kind, bounds, back, front, extra = {}) => {
    const xs = [back, front].map(xOf);
    const part = { id: `${key}:${id}`, kind, runId: run.id, numberKey: id,
      x: Math.min(...xs), width: Math.abs(xs[1] - xs[0]), z: bounds.z, height: bounds.height,
      ...itemEdges(bounds, sOf, fromLeft), coversBoxEdges: false, ...extra };
    parts.push(part);
    return part;
  };
  for (const { leg, bounds, back, front } of legs) {
    const part = add(leg.id, 'leg', bounds, back, front,
      { opaque: false, openEdges: ['left', 'right', 'top', 'bottom'] });
    const { shape } = resolveShape(legShapeOf(leg, settings), { h: bounds.height });
    shapes.push({ partId: part.id, kind: 'leg', depth: 0,
      loops: placeEndShape(shape, { ...leg, side, front, z: bounds.z }, xOf) });
  }
  for (const fill of fills) {
    const { id, bounds, back, front, face, ret } = fill;
    if (fill.type === 'panel') {
      const part = add(id, 'end_panel', bounds, back, front);
      const detail = legPanelDetail(room, view, run, fill, settings);
      if (detail) part.doorDetail = placePanelDetail(detail,
        (u) => xOf(fill.side === 'left' ? back + u : front - u), [part.x, part.x + part.width]);
    } else {
      add(id, 'filler', bounds, face.back, face.front);
      if (ret.front > ret.back) add(`${id}:return`, 'filler',
        { ...bounds, x: ret.start, width: ret.end - ret.start }, ret.back, ret.front, { numberKey: id });
    }
  }
  return { parts, shapes };
}

/** A thick free-end wall stops at its panel's inner face, else at the nearest box when it has legs. */
export function endWallFront(parts, panels, endpoint, fromLeft, fallback, hasLegs) {
  const panel = panels.find((panel) => panel.endpoint === endpoint);
  if (panel) return fromLeft ? -(panel.front.x + panel.width) : panel.front.x;
  if (!hasLegs) return fallback;
  const boxes = parts.filter(({ id }) => id.endsWith(':box'));
  return boxes.length ? Math.max(...boxes.map(({ front }) => front)) : fallback;
}

/** Joining an island base cannot bring it in front of floor legs or their recessed base ends. */
export function recessJoinedBases(joined, parts, floorLegs) {
  if (!floorLegs.length) return joined;
  // The join retains the front face's id and removes its back-face partner. Pair those removed parts in
  // drawing order, just as the join does, so unrelated bases at the same height keep their own edges.
  const kept = new Set(joined.map(({ id }) => id));
  const removed = new Set(parts.filter(({ id }) => !kept.has(id)).map(({ id }) => id));
  return joined.map((part) => {
    if (part.kind !== 'furniture_base') return part;
    const originals = [parts.find(({ id }) => id === part.id)];
    const partner = parts.find((other) => removed.has(other.id) && other.kind === part.kind
      && other.face !== part.face && Math.abs(other.z - part.z) <= 1e-6
      && Math.abs(other.height - part.height) <= 1e-6);
    if (partner) {
      originals.push(partner);
      removed.delete(partner.id);
    }
    const legs = floorLegs.filter(({ runId }) => originals.some((source) => source.runId === runId));
    if (!legs.length) return part;
    const limits = originals.filter(({ runId }) => legs.some((leg) => leg.runId === runId));
    return { ...part, front: Math.min(part.front, ...limits.map(({ front }) => front),
      ...legs.map(({ front }) => front - FLOOR_GAP)) };
  });
}
