import { activeBuildCache, withBuildCache } from './buildCache.js';
import { panelOrientation } from './cells.js';
import { runBackOffset } from './corners.js';
import { elevationParts } from './elevationParts.js';
import { elevationToPlan, wallFrame } from './geometry.js';
import { runLegFills } from './legFills.js';
import { runLegs } from './legs.js';
import { openingGeometry } from './openings.js';
import { wallEndPanelPartKey } from './parts.js';
import { planRunPieces } from './planPieces.js';
import { ccw, clipToSide, signedArea } from './planPolygons.js';
import { openingPlanDepths, projectionTightSides, recessGeometry, recessPlanShape } from './recesses.js';
import { resolveWall } from './room.js';
import { runScene } from './runScene.js';
import { wallEndPanels } from './wallEndPanels.js';
import { wallOutline } from './wallOutline.js';
import { wallSideFrame, wallSideOf } from './wallSides.js';

const EPS = 1e-8;
const TOUCH = 1 / 16;
const ceil16 = (x) => Math.ceil(x * 16 - 1e-6) / 16;
const rectangle = (a, b, c, d) => [[a, c], [b, c], [b, d], [a, d]];
const toPlan = (frame, points) => points.map(([u, v]) => {
  const { x, y } = elevationToPlan(frame, u, v);
  return [x, y];
});

/** Building prisms in native plan coordinates (no drawing y flip), independent of runs. */
export function buildingSolids(room) {
  return withBuildCache(() => activeBuildCache.byRoom('scribeBuilding', room, null, () => {
    const solids = [];
    const voids = [];
    for (const wall of room.walls) {
      if (wall.thickness > 0) solids.push({ key: `${wall.id}:wall`,
        polygon: wallOutline(room, wall).map(({ x, y }) => [x, y]), bottom: 0, top: wall.height });
      for (const recess of wall.recesses ?? []) {
        const frame = wallSideFrame(room, wall, wallSideOf(recess));
        const { bottom, top } = recessGeometry(recess, frame.length, wall.height);
        const tight = projectionTightSides(room, wall, recess, frame.length);
        // The plan drawing hides raised fills/knockouts with dashed lines. Their section is
        // still building at bottom..top, so request the same section at floor level.
        const shape = recessPlanShape({ ...recess, bottom: 0 }, frame.length, wall.height, wall.thickness, tight);
        if (shape.fill) solids.push({ key: `${recess.id}:fill`,
          polygon: toPlan(frame, shape.fill), bottom, top });
        if (shape.knockout) voids.push({ key: `${recess.id}:knockout`,
          polygon: toPlan(frame, shape.knockout), bottom, top });
      }
      for (const opening of wall.openings ?? []) {
        const frame = wallFrame(room, wall);
        const { jamb } = openingGeometry(opening, frame.length);
        const depths = openingPlanDepths(wall, opening);
        voids.push({ key: `${opening.id}:void`, bottom: jamb.z, top: jamb.z + jamb.height,
          polygon: toPlan(frame, rectangle(jamb.x, jamb.x + jamb.width, depths.back, depths.face)) });
      }
      for (const soffit of wall.soffits ?? []) {
        const frame = wallSideFrame(room, wall, wallSideOf(soffit));
        solids.push({ key: soffit.id, bottom: soffit.bottom, top: wall.height,
          polygon: toPlan(frame, rectangle(soffit.x, soffit.x + soffit.width, 0, soffit.depth)) });
      }
    }
    return { solids, voids };
  }), room);
}

function faceBuilding(room, wall, side) {
  return activeBuildCache.byRoom(`scribeFace:${wall.id}:${side}`, room, null, () => {
    const frame = wallSideFrame(room, wall, side);
    const local = (prism) => ({ ...prism, polygon: prism.polygon.map(([x, y]) => {
      const dx = x - frame.leftPoint.x;
      const dy = y - frame.leftPoint.y;
      return [dx * frame.r.x + dy * frame.r.y, dx * frame.n.x + dy * frame.n.y];
    }) });
    const building = buildingSolids(room);
    return { solids: building.solids.map(local), voids: building.voids.map(local) };
  });
}

// Open polygon interiors: a ray along a wall's face is tangent, not side contact.
function inside(polygon, [x, y], closed) {
  let hit = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [ax, ay] = polygon[j];
    const [bx, by] = polygon[i];
    const cross = (bx - ax) * (y - ay) - (by - ay) * (x - ax);
    if (Math.abs(cross) < EPS && x >= Math.min(ax, bx) - EPS && x <= Math.max(ax, bx) + EPS
      && y >= Math.min(ay, by) - EPS && y <= Math.max(ay, by) + EPS) return closed;
    if ((ay > y) !== (by > y) && x < ax + (bx - ax) * (y - ay) / (by - ay)) hit = !hit;
  }
  return hit;
}

/** Interior intervals along an axis ray, including concave projection sections. */
function rayIntervals(polygon, point, direction, closed = false) {
  const axis = direction[0] ? 0 : 1;
  const other = 1 - axis;
  const crossings = [0];
  for (let i = 0; i < polygon.length; i += 1) {
    const a = polygon[i];
    const b = polygon[(i + 1) % polygon.length];
    const delta = b[other] - a[other];
    if (Math.abs(delta) < EPS) continue;
    const t = (point[other] - a[other]) / delta;
    if (t < -EPS || t > 1 + EPS) continue;
    const distance = (a[axis] + t * (b[axis] - a[axis]) - point[axis]) / direction[axis];
    if (distance >= -EPS) crossings.push(Math.max(0, distance));
  }
  const sorted = [...new Set(crossings)].sort((a, b) => a - b);
  const intervals = [];
  for (let i = 1; i < sorted.length; i += 1) {
    const a = sorted[i - 1];
    const b = sorted[i];
    const mid = (a + b) / 2;
    if (b - a > EPS && inside(polygon, point.map((v, k) => v + direction[k] * mid), closed)) intervals.push([a, b]);
  }
  return intervals;
}

function subtractIntervals(intervals, cuts) {
  for (const [a, b] of cuts) intervals = intervals.flatMap(([lo, hi]) => {
    if (b <= lo || a >= hi) return [[lo, hi]];
    return [...(a > lo ? [[lo, a]] : []), ...(b < hi ? [[b, hi]] : [])];
  });
  return intervals;
}

function rayDistance(building, part, point, direction, z) {
  const cuts = building.voids.filter((v) => z >= v.bottom - EPS && z <= v.top + EPS)
    .flatMap((v) => rayIntervals(v.polygon, point, direction, true));
  let first = Infinity;
  for (const solid of building.solids) {
    if (z < solid.bottom - EPS || z > solid.top + EPS
      || Math.min(solid.top, part.top) - Math.max(solid.bottom, part.bottom) <= TOUCH) continue;
    const intervals = subtractIntervals(rayIntervals(solid.polygon, point, direction), cuts);
    for (const [a, b] of intervals) if (b - a > EPS) first = Math.min(first, a);
  }
  return first;
}

function clipPolygon(polygon, clip) {
  const center = clip.reduce(([x, y], p) => [x + p[0] / clip.length, y + p[1] / clip.length], [0, 0]);
  for (let i = 0; i < clip.length; i += 1) polygon = clipToSide(polygon, clip[i], clip[(i + 1) % clip.length], center);
  return polygon;
}

// Voids are convex rectangles. Keep each outside half-plane, then continue with the inside.
function subtractPolygon(polygon, voidPolygon) {
  const clip = ccw(voidPolygon);
  const result = [];
  for (let i = 0; i < clip.length && polygon.length; i += 1) {
    const a = clip[i];
    const b = clip[(i + 1) % clip.length];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const outside = clipToSide(polygon, a, b, [a[0] + dy, a[1] - dx]);
    if (Math.abs(signedArea(outside)) > EPS) result.push(outside);
    polygon = clipToSide(polygon, a, b, [a[0] - dy, a[1] + dx]);
  }
  return result;
}

function horizontalContact(building, part, upper) {
  const height = upper ? part.top : part.bottom;
  const boundaries = [...building.solids.map((solid) => ({ height: upper ? solid.bottom : solid.top, solid })),
    ...building.voids.map((cut) => ({ height: upper ? cut.top : cut.bottom, cut }))];
  const footprint = rectangle(part.start, part.end, part.back, part.front);
  return boundaries.some((boundary) => {
    if (Math.abs(boundary.height - height) > TOUCH + EPS) return false;
    const z = boundary.height + (upper ? EPS * 10 : -EPS * 10);
    const voids = building.voids.filter((v) => z > v.bottom && z < v.top);
    return building.solids.some((solid) => {
      if ((boundary.solid && boundary.solid !== solid) || z <= solid.bottom || z >= solid.top) return false;
      let polygons = [clipPolygon(solid.polygon, footprint)];
      if (boundary.cut) polygons = polygons.map((p) => clipPolygon(p, boundary.cut.polygon));
      for (const v of voids) polygons = polygons.flatMap((p) => subtractPolygon(p, v.polygon));
      return polygons.some((p) => Math.abs(signedArea(p)) > EPS
        && Math.max(...p.map(([u]) => u)) - Math.min(...p.map(([u]) => u)) > TOUCH
        && Math.max(...p.map(([, v]) => v)) - Math.min(...p.map(([, v]) => v)) > TOUCH);
    });
  });
}

/** All six contact amounts; report producers choose the non-thickness axes they order. */
export function edgeScribe(room, settings, part) {
  return withBuildCache(() => {
    const wall = room.walls.find(({ id }) => id === part.wallId);
    const building = faceBuilding(room, wall, part.side ?? 'front');
    const { start, end, back, front, bottom, top, visible = 'front' } = part;
    const amounts = { left: 0, right: 0, back: 0, front: 0, bottom: 0, top: 0 };
    const edges = {
      left: { points: [[start, back], [start, front]], direction: [-1, 0] },
      right: { points: [[end, back], [end, front]], direction: [1, 0] },
      back: { points: [[start, back], [end, back]], direction: [0, -1] },
      front: { points: [[start, front], [end, front]], direction: [0, 1] },
    };
    const heights = [bottom, (bottom + top) / 2, top];
    for (const [edge, { points, direction }] of Object.entries(edges)) {
      const mid = points[0].map((v, i) => (v + points[1][i]) / 2);
      if (![...points, mid].some((p) => heights.some((z) => rayDistance(building, part, p, direction, z) <= TOUCH + EPS))) continue;
      const visiblePoints = points.filter(([u, v]) => visible === 'top'
        || (visible === 'front' && v === front)
        || (visible === 'left' && u === start) || (visible === 'right' && u === end));
      const gaps = visiblePoints.flatMap((p) => heights.map((z) => rayDistance(building, part, p, direction, z)))
        .filter((gap) => gap <= 6 + EPS);
      const gap = gaps.length ? Math.max(...gaps) : 0;
      // Contact tolerance absorbs small clearances; only a larger visible angled gap grows the order.
      amounts[edge] = ceil16(settings.scribe + (gap > TOUCH + EPS ? gap : 0));
    }
    if (bottom <= TOUCH + EPS || horizontalContact(building, part, false)) amounts.bottom = ceil16(settings.scribe);
    if (top >= wall.height - TOUCH - EPS || horizontalContact(building, part, true)) amounts.top = ceil16(settings.scribe);
    return amounts;
  }, room);
}

function outerFace(range, pieces, run) {
  const middle = (range.start + range.end) / 2;
  const boxes = pieces.filter((p) => p.kind === 'cabinet');
  const nearest = boxes.sort((a, b) => Math.abs(a.x + a.width / 2 - middle) - Math.abs(b.x + b.width / 2 - middle))[0];
  return middle <= (nearest ? nearest.x + nearest.width / 2 : run.x + run.width / 2) ? 'left' : 'right';
}

/** Contact ranges retain the exact planSolidParts ids; returned pieces remain separate. */
export function partScribe(room, settings) {
  return withBuildCache(() => activeBuildCache.byRoom('partScribe', room, settings, () => {
    const result = new Map();
    const add = (key, part) => {
      const amounts = edgeScribe(room, settings, part);
      const previous = result.get(key);
      // A corner frame can have two plan ranges under one reported key.
      result.set(key, previous ? Object.fromEntries(Object.keys(amounts)
        .map((edge) => [edge, Math.max(previous[edge], amounts[edge])])) : amounts);
    };
    for (const stored of room.walls) {
      for (const panel of wallEndPanels(room, stored, settings)) {
        const key = wallEndPanelPartKey(stored.id, panel.endpoint);
        const part = { wallId: stored.id, side: 'front', start: panel.front.x,
          end: panel.front.x + panel.width, back: -panel.thickness - panel.back.depth,
          front: panel.front.depth, bottom: panel.bottom, top: panel.top,
          visible: panel.front.side };
        add(key, part);
        for (const ret of panel.returns ?? []) add(`${key}:return-${ret.edge}`, { ...part, ...ret });
      }
      for (const run of stored.runs ?? []) {
        const side = wallSideOf(run);
        const wall = resolveWall(room, stored, side);
        const scene = runScene(room, wall, run, settings);
        const { result: layout, cells, faceLayouts, frames, cornerFrames } = scene;
        const plan = planRunPieces(room, wall, run, settings, layout, faceLayouts);
        const pieces = [...layout.pieces, ...cells.pieces];
        const byId = new Map(pieces.map((p) => [p.id, p]));
        const frameById = new Map([...frames.regions.map((f) => [f.id, f]),
          ...cornerFrames.map((f) => [`${f.columnId}:frame`, f.frame])]);
        const base = { wallId: stored.id, side, bottom: run.z, top: run.z + run.height, visible: 'front' };
        const addRange = (range, kind) => {
          const piece = frameById.get(range.key) ?? byId.get(range.key) ?? byId.get(range.key.split(':')[0]);
          const orientation = panelOrientation(piece);
          const corner = range.key.endsWith(':return') ? faceLayouts.get(range.key.slice(0, -7))?.corner : null;
          const visible = corner ? kind === 'end_panel' ? 'front' : corner.dir > 0 ? 'right' : 'left'
            : kind === 'end_panel' || orientation === 'side' ? outerFace(range, pieces, run)
              : orientation === 'top' ? 'top' : 'front';
          add(range.key, { ...base, bottom: piece?.z ?? base.bottom,
            top: piece ? piece.z + piece.height : base.top, ...range, visible });
        };
        for (const box of plan.boxes) if (!box.dashed) addRange(box, 'cabinet');
        for (const face of plan.faces) if (['filler', 'end_panel', 'panel', 'frame'].includes(face.kind)) addRange(face, face.kind);
        for (const ret of plan.returns) addRange(ret, 'filler');
        // Stacked panels hidden by the topmost plan face still have an ordered rectangle.
        if (cells.pieces.some((p) => p.kind === 'panel' && !result.has(p.id))) {
          for (const p of elevationParts(room, stored, side, settings)) {
            if (p.runId === run.id && p.kind === 'panel' && !result.has(p.id)) addRange({
              key: p.id, start: p.x, end: p.x + p.width, back: p.back, front: p.front,
              bottom: p.z, top: p.z + p.height,
            }, 'panel');
          }
        }
        // Horizontal tees are omitted from the plan view, including their return band.
        for (const tee of scene.tees.filter((t) => t.orientation === 'horizontal')) {
          const back = run.depth + runBackOffset(run);
          const range = { ...base, start: tee.x, end: tee.x + tee.width, back,
            front: back + settings.teeThickness, bottom: tee.z, top: tee.z + tee.height };
          add(tee.id, range);
          if (settings.fillerReturnDepth > 0) add(`${tee.id}:return`, { ...range,
            back: back + settings.fillerReturnTongue - settings.fillerReturnDepth,
            front: back + settings.fillerReturnTongue, bottom: tee.ret.start, top: tee.ret.end });
        }
        for (const fill of runLegFills(room, wall, run, settings)) {
          const { bounds, id, back, front, face, ret, returns = [] } = fill;
          const range = { ...base, start: bounds.x, end: bounds.x + bounds.width,
            back: face?.back ?? back, front: face?.front ?? front,
            bottom: bounds.z, top: bounds.z + bounds.height };
          if (fill.type === 'panel') range.visible = fill.side;
          add(id, range);
          if (ret) add(`${id}:return`, { ...range, ...ret });
          for (const returned of returns) add(`${id}:return-${returned.edge}`, { ...range, ...returned });
        }
        for (const { leg, bounds, back, front } of runLegs(room, wall, run, settings)) {
          if (leg.height === 'feet') continue;
          add(leg.id, { ...base, start: bounds.x, end: bounds.x + bounds.width,
            back, front, bottom: bounds.z, top: bounds.z + bounds.height });
        }
      }
    }
    return result;
  }), room);
}
