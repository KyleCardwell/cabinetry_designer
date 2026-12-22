import { bandOutline, frontContour } from './bandEnds.js';
import { recessGeometry, recessesOn } from './recesses.js';
import { soffitsOn } from './soffits.js';

const EPSILON = 1e-6;
const JOINED = new Set(['countertop', 'furniture_base']);
const HOOD_BANDS = new Set(['crown', 'top_mold']);

/** The wall's projections and soffits on one face, as `{ id, kind, s0, s1, depth, z, height }` (EV3.1). */
export function faceFeatures(view) {
  const projections = recessesOn(view)
    .map((recess) => ({ recess, geometry: recessGeometry(recess, view.length, view.height) }))
    .filter(({ geometry }) => geometry.plane > 0)
    .map(({ recess, geometry }) => ({
      id: recess.id, kind: 'projection', s0: geometry.x, s1: geometry.x + geometry.width,
      depth: geometry.plane, z: geometry.bottom, height: geometry.top - geometry.bottom,
    }));
  const soffits = soffitsOn(view).map((soffit) => ({
    id: soffit.id, kind: 'soffit', s0: soffit.x, s1: soffit.x + soffit.width,
    depth: soffit.depth, z: soffit.bottom, height: view.height - soffit.bottom,
  }));
  return [...projections, ...soffits].filter(({ s0, s1, height }) => s1 - s0 > EPSILON && height > EPSILON);
}

/**
 * At a free wall end, the front and back faces' countertop and furniture base of one `z` and height become one
 * part across the wall (EV3.1): the front piece's id and run, the outline joined front contour to front contour,
 * and the profile lines of both running straight across. Its near edge is `nearest`, no farther back than either.
 * A hood's own front and back crown and top mold join the same way (AS3.2).
 */
export function joinIslandBands(parts, { nearest }) {
  const used = new Set();
  const joined = new Map();
  for (const part of parts) {
    const hood = HOOD_BANDS.has(part.kind) && !part.hoodBack;
    if ((!hood && (!JOINED.has(part.kind) || part.face !== 'front')) || used.has(part.id)) continue;
    const other = parts.find((candidate) => (hood
      ? candidate.hoodBack && candidate.runId === part.runId && Math.abs(candidate.front - part.front) <= EPSILON
      : candidate.face === 'back') && candidate.kind === part.kind
      && !used.has(candidate.id) && Math.abs(candidate.z - part.z) <= EPSILON
      && Math.abs(candidate.height - part.height) <= EPSILON);
    if (!other) continue;
    used.add(part.id);
    used.add(other.id);
    const [left, right] = part.x <= other.x ? [part, other] : [other, part];
    const x = Math.min(part.x, other.x);
    const width = Math.max(part.x + part.width, other.x + other.width) - x;
    const heights = new Set([...(part.lines ?? []), ...(other.lines ?? [])].map(({ z1 }) => z1));
    joined.set(part.id, {
      ...part, x, width, back: Math.min(part.back, other.back),
      front: Math.max(part.front, other.front, nearest),
      ...(left.outline && right.outline ? { outline: bandOutline(
        frontContour(left.outline, -1), frontContour(right.outline, 1), part.z, part.height) } : {}),
      ...(heights.size ? { lines: [...heights].sort((a, b) => a - b)
        .map((z) => ({ x1: x, z1: z, x2: x + width, z2: z })) } : {}),
    });
  }
  return parts.filter(({ id }) => !used.has(id) || joined.has(id)).map((part) => {
    const result = joined.get(part.id) ?? part;
    delete result.hoodBack;
    return result;
  });
}
