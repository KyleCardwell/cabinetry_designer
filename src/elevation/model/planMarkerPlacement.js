import { cross, dot, elevationToPlan, planPointToWallX, subtract } from './geometry.js';
import { endViewDrawing } from './endViews.js';
import { frontDepth } from './corners.js';
import { polygonContainsPoint, runFootprint } from './footprints.js';
import { planSideReach } from './planDimensions.js';
import { sectionX } from './sections.js';
import { combinedGroups, faceKeyParts } from './topology.js';
import { wallSideFrame, wallSideOf } from './wallSides.js';
import { wallOutline } from './wallOutline.js';

/**
 * Where an elevation's plan marker sits, on its lead face's frame, before the symbol is added. A face alone
 * centres on its runs (its length when it has none); a combined elevation (Kyle 2026-10-23) centres on all
 * its faces' walls and clears the deepest cabinets and dimension rows of any of them. `rowsAt(wall, side)`
 * gives where a face's rows end (or null); `clearance` is the gap past the cabinets.
 */
export function planMarkerPlacement(room, key, settings, { clearance, rowsAt }) {
  const wallById = new Map((room?.walls ?? []).map((wall) => [wall.id, wall]));
  const group = combinedGroups(room).find(({ faces }) => faces.includes(key));
  const lead = faceKeyParts(key);
  const frame = wallSideFrame(room, wallById.get(lead.wallId), lead.side);
  const faces = (group?.faces ?? [key]).map(faceKeyParts).filter(({ wallId }) => wallById.has(wallId));
  let low = Infinity;
  let high = -Infinity;
  let offset = 0;
  let hasRuns = false;
  for (const { wallId, side } of faces) {
    const wall = wallById.get(wallId);
    const faceFrame = wallSideFrame(room, wall, side);
    const runs = (wall.runs ?? []).filter((run) => wallSideOf(run) === side);
    hasRuns ||= runs.length > 0;
    const span = group || runs.length === 0 ? [0, faceFrame.length]
      : [Math.min(...runs.map((run) => run.x)), Math.max(...runs.map((run) => run.x + run.width))];
    const reach = Math.max(planSideReach(room, wall, side, settings) + clearance, rowsAt(wall, side) ?? 0);
    for (const x of span) {
      const point = elevationToPlan(faceFrame, x, reach);
      const along = planPointToWallX(frame, point);
      low = Math.min(low, along);
      high = Math.max(high, along);
      offset = Math.max(offset, dot(subtract(point, frame.leftPoint), frame.n));
    }
  }
  return { frame, center: (low + high) / 2, offset, hasRuns };
}

/** Inches between an end panel's outer face and the point of a marker out in front of the cabinets (EV5.1.2). */
const END_MARKER_GAP = 3;

/** A section circle moves only out from its own face; the cut always stays at the same wall x. */
export function sectionMarkerPlacement(room, section, settings, { clearance, radius, rowsAt }) {
  const wall = room.walls.find(({ id }) => id === section.wallId);
  if (!wall) return null;
  const side = wallSideOf(section);
  const frame = wallSideFrame(room, wall, side);
  const x = sectionX(section, frame.length);
  const opposite = side === 'front' ? 'back' : 'front';
  const farReach = Math.max(0, ...wall.runs.filter((run) => wallSideOf(run) === opposite
    && frame.length - x >= run.x - 1e-6 && frame.length - x <= run.x + run.width + 1e-6)
    .map((run) => frontDepth(run, settings)));
  const start = elevationToPlan(frame, x, -wall.thickness - farReach - clearance);
  const origin = elevationToPlan(frame, x, 0);
  const reach = Math.max(planSideReach(room, wall, side, settings) + clearance,
    rowsAt?.(wall, side) ?? 0) + radius;
  const point = elevationToPlan(frame, x, reach);
  const sign = section.look === 'right' ? 1 : -1;
  const direction = { x: sign * frame.r.x + 0, y: sign * frame.r.y + 0 };
  const walls = room.walls.filter((other) => other.id !== wall.id && other.thickness > 0)
    .map((other) => wallOutline(room, other));
  const clearPath = (candidate) => !walls.some((polygon) => polygonContainsPoint(polygon, candidate)
    || polygon.some((a, i) => crossesWall(origin, candidate, a, polygon[(i + 1) % polygon.length])));
  return {
    point, direction,
    lineTo(center) {
      return [start, { x: center.x - frame.n.x * radius, y: center.y - frame.n.y * radius }];
    },
    positions({ outStep }) {
      const positions = Array.from({ length: 9 }, (_, i) => elevationToPlan(frame, x, reach + i * outStep))
        .filter(clearPath);
      if (positions.length) return positions;
      // A nearby wall can block even the preferred clearance. Stop before it instead of crossing it.
      let low = 0;
      let high = reach;
      for (let i = 0; i < 48; i += 1) {
        const mid = (low + high) / 2;
        if (clearPath(elevationToPlan(frame, x, mid))) low = mid;
        else high = mid;
      }
      return [elevationToPlan(frame, x, Math.max(0, low - radius - 1e-6))];
    },
  };
}

/** An end marker's shared plan position, centered on its parts and clear of the nearest piece (EV3). */
export function endViewMarkerPlacement(room, view, settings, { clearance }) {
  const drawing = endViewDrawing(room, view.end, settings);
  if (!drawing?.parts.length) return null;
  const wall = room.walls.find(({ id }) => id === view.end.wallId);
  const run = view.end.kind === 'run' ? wall.runs.find(({ id }) => id === view.end.runId) : null;
  const side = run ? wallSideOf(run) : 'front';
  const frame = wallSideFrame(room, wall, side);
  const fromLeft = run ? view.end.side === 'left' : view.end.endpoint === frame.leftEndpoint;
  const sign = fromLeft ? -1 : 1;
  const low = Math.min(...drawing.parts.map(({ x }) => x));
  const high = Math.max(...drawing.parts.map(({ x, width }) => x + width));
  const depth = -sign * ((low + high) / 2 - drawing.wallPlane);
  const outer = Math.max(...drawing.parts.map(({ front }) => front));
  const point = elevationToPlan(frame, sign * (outer + clearance), depth);
  const direction = { x: sign * frame.r.x + 0, y: sign * frame.r.y + 0 };
  const panels = drawing.parts.filter(({ kind }) => kind === 'end_panel');
  const nearest = (panels.length ? panels : drawing.parts.filter(({ kind }) => kind === 'profile'))
    .reduce((a, b) => !a || b.front > a.front ? b : a, null) ?? drawing.parts[0];
  const panelDepth = -sign * (nearest.x + nearest.width / 2 - drawing.wallPlane);
  const origin = elevationToPlan(frame, sign * (nearest.front + nearest.back) / 2,
    panelDepth);
  // Whole wall outlines deliberately include doors and windows.
  const walls = room.walls.filter(({ thickness }) => thickness > 0).map((wall) => wallOutline(room, wall));
  const clearPath = (candidate) => !walls.some((polygon) => (
    polygonContainsPoint(polygon, candidate) || polygon.some((start, i) => (
      crossesWall(origin, candidate, start, polygon[(i + 1) % polygon.length])
    ))
  ));
  // A cabinet covering the preferred end position makes the front fallback the first choice.
  const blocked = !clearPath(point) || room.walls.some((wall) => wall.runs.some((run) => (
    polygonContainsPoint(runFootprint(wallSideFrame(room, wall, wallSideOf(run)), run, settings), point)
  )));
  const front = Math.max(planSideReach(room, wall, side, settings),
    -sign * (low - drawing.wallPlane), -sign * (high - drawing.wallPlane));
  return {
    point,
    direction,
    /** `tip` is how far the flag's point reaches from the marker's center. */
    positions({ outStep, sideStep, tip, sideOrder = 1 }) {
      const nearby = ({ a, b }) => a < 4 && Math.abs(b) <= 2;
      const candidates = Array.from({ length: 12 }, (_, a) => (
        Array.from({ length: 9 }, (_, i) => ({ a, b: i - 4 }))
      )).flat().sort((one, two) => Number(nearby(two)) - Number(nearby(one))
        || one.a + Math.abs(one.b) - two.a - Math.abs(two.b)
        || one.a - two.a || two.b - one.b);
      const past = candidates.flatMap(({ a, b }) => {
        const shift = sign * sideOrder * b * sideStep;
        const across = depth + shift;
        if (run && across < 0) return [];
        return [{ a, b, point: {
          x: point.x + direction.x * a * outStep + frame.n.x * shift,
          y: point.y + direction.y * a * outStep + frame.n.y * shift,
        } }];
      });
      const fronts = run || depth >= 0 ? [1, -1] : [-1, 1];
      const alongside = fronts.flatMap((face) => {
        if (run && face < 0) return [];
        const reach = face > 0 ? front : wall.thickness + planSideReach(room, wall, 'back', settings);
        // The flag's point, not the circle, stops short of the panel's outer face, or level with it when that's
        // all that fits (EV5.1.2).
        const places = [{ back: 0, gap: END_MARKER_GAP }, { back: 0, gap: 0 }, { back: 1, gap: 0 }, { back: 2, gap: 0 }];
        return Array.from({ length: 12 }, (_, step) => places.map(({ back, gap }) => ({
          step, back,
          point: elevationToPlan(frame, sign * (nearest.front + gap + tip - back * outStep),
            face * (reach + clearance + step * sideStep)),
        }))).flat();
      });
      const ordered = blocked ? [
        ...alongside.filter(({ step, back }) => back === 0 && step <= 2),
        ...past.filter(nearby),
        ...alongside.filter(({ step, back }) => back === 0 && step > 2),
        ...past.filter((candidate) => !nearby(candidate)),
        ...alongside.filter(({ back }) => back > 0),
      ] : [...past, ...alongside];
      const positions = ordered.map(({ point }) => point).filter(clearPath);
      if (positions.length) return positions;

      // In a tight room, pull the straight-past-panel point back before the first wall.
      const target = elevationToPlan(frame, sign * (nearest.front + clearance), panelDepth);
      const between = (t) => ({
        x: origin.x + (target.x - origin.x) * t,
        y: origin.y + (target.y - origin.y) * t,
      });
      let low = 0;
      let high = 1;
      for (let i = 0; i < 48; i += 1) {
        const middle = (low + high) / 2;
        if (clearPath(between(middle))) low = middle;
        else high = middle;
      }
      return [between(Math.max(0, low - 1e-6))];
    },
  };
}

function crossesWall(origin, target, start, end) {
  const ray = subtract(target, origin);
  const edge = subtract(end, start);
  const denominator = cross(ray, edge);
  if (Math.abs(denominator) < 1e-9) return false;
  const delta = subtract(start, origin);
  const t = cross(delta, edge) / denominator;
  const u = cross(delta, ray) / denominator;
  return t > 1e-6 && t <= 1 + 1e-6 && u >= -1e-6 && u <= 1 + 1e-6;
}
