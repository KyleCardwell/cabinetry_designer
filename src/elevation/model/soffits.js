import { v4 as uuid } from 'uuid';
import { CABINET_TYPE_IDS, DEFAULT_PREFS } from './constants.js';
import { cornerAt, spanCorner } from './corners.js';
import { wallLength } from './geometry.js';
import { landingProjection, landingsOn } from './landings.js';
import { boxTopOf, moldingStack } from './profile.js';
import { withRunCrownTop } from './crownLines.js';
import { recessGeometry, recessesOn, uncoveredSpans } from './recesses.js';
import { roundTo } from './units.js';
import { featuresOn, wallSideOf, wallViewForRun } from './wallSides.js';

const SPAN_EPSILON = 1e-6;

export const SOFFIT_MOLDINGS = ['crown', 'topMold', 'none'];

/** Return the soffits visible on one side of a wall. */
export function soffitsOn(wallOrView, side) {
  return featuresOn('soffits', wallOrView, side);
}

function anchoredDatum(room, view, anchor, side) {
  if (!anchor) return null;
  const offset = anchor.offset ?? 0;
  if (anchor.to === 'end') {
    return side === 'left' ? offset : wallLength(view) - offset;
  }
  if (anchor.to === 'wall') {
    const interval = landingsOn(room, view).find((entry) => entry.wallId === anchor.wallId);
    if (!interval) return null;
    return side === 'left' ? interval.b + offset : interval.a - offset;
  }
  return null;
}

/** Resolve a soffit's persisted span from any anchored ends. */
export function resolveSoffitSpan(room, view, soffit) {
  const left = anchoredDatum(room, view, soffit.anchors?.left, 'left');
  const right = anchoredDatum(room, view, soffit.anchors?.right, 'right');
  if (left !== null && right !== null) return { x: left, width: right - left };
  if (left !== null) return { x: left, width: soffit.width };
  if (right !== null) return { x: right - soffit.width, width: soffit.width };
  return { x: soffit.x, width: soffit.width };
}

/** Return the cabinet-to-soffit molding height for a resolved profile. */
export function soffitMoldingDrop(molding, profile) {
  if (molding === 'crown') return moldingStack(profile);
  if (molding === 'topMold') return profile.topMoldHeight;
  return 0;
}

/** Return the lowest soffit that overlaps an upper or tall run. */
function soffitOverRun(wall, run) {
  if (run.cabinetTypeId !== CABINET_TYPE_IDS.UPPER
    && run.cabinetTypeId !== CABINET_TYPE_IDS.TALL) return null;
  const runRight = run.x + run.width;
  // A recess top below the ceiling acts like a soffit for the runs on it (SPEC-38).
  const recessTop = run._plane && run._plane.top < wall.height - SPAN_EPSILON
    ? [{
        id: run._plane.recessId,
        x: run._plane.x,
        width: run._plane.width,
        bottom: run._plane.top,
        molding: run._plane.molding,
      }]
    : [];
  return [...soffitsOn(wall, wallSideOf(run)), ...recessTop]
    .filter((soffit) => (
      Math.min(runRight, soffit.x + soffit.width) - Math.max(run.x, soffit.x)
        > SPAN_EPSILON
    ))
    .sort((a, b) => a.bottom - b.bottom)[0] ?? null;
}

/** Return the lowest overlapping soffit that governs the profile's crown line. */
export function governingSoffit(wall, run, profile) {
  const soffit = soffitOverRun(wallViewForRun(wall, run), run);
  if (!soffit) return null;
  const runProfile = withRunCrownTop(profile, run);
  const crownTop = boxTopOf(runProfile) + moldingStack(runProfile);
  return soffit.bottom <= crownTop + SPAN_EPSILON ? soffit : null;
}

/** Return which soffit sides are flush with their anchored wing walls. */
export function soffitFlushSides(room, view, soffit) {
  return Object.fromEntries(['left', 'right'].map((side) => {
    const anchor = soffit.anchors?.[side];
    if (anchor?.to !== 'wall' || (anchor.offset ?? 0) > SPAN_EPSILON) {
      return [side, false];
    }
    const projection = landingProjection(room, view, anchor.wallId);
    return [
      side,
      projection !== null && Math.abs(projection - soffit.depth) <= SPAN_EPSILON,
    ];
  }));
}

/** Return wing-wall seam endpoints hidden by flush soffits. */
export function soffitSeams(room, view) {
  const landings = landingsOn(room, view);
  return soffitsOn(view).flatMap((soffit) => {
    const flush = soffitFlushSides(room, view, soffit);
    return ['left', 'right'].flatMap((side) => {
      if (!flush[side]) return [];
      const wallId = soffit.anchors[side].wallId;
      const landing = landings.find((entry) => entry.wallId === wallId);
      if (!landing) return [];
      return [{
        wallId,
        x: side === 'left' ? landing.b : landing.a,
        bottom: soffit.bottom,
      }];
    });
  });
}

/**
 * Where a soffit butts a projection just as deep (Kyle 2026-10-16): they read as one face, so the side they
 * share isn't drawn where both are there. Each join names the soffit, the projection, the soffit side it's
 * on (`side`), its x, and the hidden span [bottom, top].
 */
export function soffitProjectionJoins(view) {
  const projections = recessesOn(view)
    .filter((recess) => recess.kind === 'projection')
    .map((recess) => ({ id: recess.id, ...recessGeometry(recess, view.length ?? wallLength(view), view.height) }));
  return soffitsOn(view).flatMap((soffit) => ['left', 'right'].flatMap((side) => {
    const x = side === 'left' ? soffit.x : soffit.x + soffit.width;
    return projections.flatMap((projection) => {
      const edge = side === 'left' ? projection.x + projection.width : projection.x;
      const bottom = Math.max(soffit.bottom, projection.bottom);
      const top = Math.min(projection.top, view.height);
      if (Math.abs(edge - x) > SPAN_EPSILON || Math.abs(projection.depth - soffit.depth) > SPAN_EPSILON
        || top <= bottom + SPAN_EPSILON) return [];
      return [{ soffitId: soffit.id, projectionId: projection.id, side, x, bottom, top }];
    });
  }));
}

/**
 * An outline's sides where flush neighbours join it: `joined` is { left, right } lists of joins. Joined sides
 * are left open (`openEdges`) and drawn as `lines` only where no join hides them.
 */
export function joinedSides(rect, joined) {
  const openEdges = ['left', 'right'].filter((edge) => joined[edge]?.length > 0);
  const lines = openEdges.flatMap((edge) => {
    const x = edge === 'left' ? rect.x : rect.x + rect.width;
    const hidden = joined[edge].map((join) => ({ start: join.bottom, end: join.top }));
    return uncoveredSpans(rect.z, rect.z + rect.height, hidden)
      .map(({ start, end }) => ({ x1: x, z1: start, x2: x, z2: end }));
  });
  return { openEdges, lines };
}

/** The joins on a soffit's sides, by side, leaving out sides already flush with a wing wall. */
export function soffitJoinsBySide(joins, soffit, flush = {}) {
  const mine = joins.filter((join) => join.soffitId === soffit.id);
  return Object.fromEntries(['left', 'right']
    .filter((side) => !flush[side])
    .map((side) => [side, mine.filter((join) => join.side === side)]));
}

/** The joins on a projection's sides, by side: a soffit joined on its left meets the projection's right. */
export function projectionJoinsBySide(joins, projectionId) {
  const mine = joins.filter((join) => join.projectionId === projectionId);
  return {
    left: mine.filter((join) => join.side === 'right'),
    right: mine.filter((join) => join.side === 'left'),
  };
}

function anchoredIntoCorner(anchor, corner) {
  return corner.anchorWallId
    ? anchor?.to === 'wall' && anchor.wallId === corner.anchorWallId
    : anchor?.to === 'end';
}

/**
 * Soffits on another wall that die into this face's corners or wing walls (SPEC-38.1), as returns for its
 * elevation, like corner-anchored cabinets: { key, wallId, soffitId, x, width, bottom, top }. A soffit counts
 * when its end is anchored into the corner: to its wall end at a connected inside corner or at a wing wall's
 * landed end, or, seen from the wing wall, to the wing wall from the host it lands on.
 */
export function soffitReturns(room, view) {
  const length = wallLength(view);
  const returns = [];
  const add = (key, neighbor, soffit, x, width) => returns.push({
    key,
    wallId: neighbor.id,
    soffitId: soffit.id,
    x,
    width,
    bottom: soffit.bottom,
    top: view.height,
  });

  for (const side of ['left', 'right']) {
    const corner = cornerAt(room, view, side);
    if (corner.type !== 'inside') continue;
    const neighbor = room.walls.find((candidate) => candidate.id === corner.neighborWallId);
    const sine = Math.sin(corner.angle * Math.PI / 180);
    if (!neighbor || Math.abs(sine) < SPAN_EPSILON) continue;
    for (const soffit of soffitsOn(neighbor, corner.neighborWallSide)) {
      if (!anchoredIntoCorner(soffit.anchors?.[corner.neighborSide], corner)) continue;
      const width = Math.min(length, soffit.depth / sine);
      add(`${side}:${neighbor.id}:${soffit.id}`, neighbor, soffit, side === 'left' ? 0 : length - width, width);
    }
  }

  for (const { wallId, a, b } of landingsOn(room, view)) {
    const landed = room.walls.find((candidate) => candidate.id === wallId);
    if (!landed) continue;
    for (const side of ['left', 'right']) {
      const corner = spanCorner(room, view, {
        wallSide: view.side,
        anchors: { [side]: { to: 'wall', wallId } },
      }, side);
      const sine = Math.sin(corner.angle * Math.PI / 180);
      if (corner.type !== 'inside' || Math.abs(sine) < SPAN_EPSILON) continue;
      for (const soffit of soffitsOn(landed, corner.neighborWallSide)) {
        if (soffit.anchors?.[corner.neighborSide]?.to !== 'end') continue;
        const width = soffit.depth / sine;
        add(`landing:${wallId}:${side}:${soffit.id}`, landed, soffit, side === 'left' ? b : a - width, width);
      }
    }
  }
  return returns;
}

/** Apply a covering soffit's box-top limit to a run profile. */
export function profileUnderSoffit(profile, wall, run) {
  profile = withRunCrownTop(profile, run);
  const soffit = governingSoffit(wall, run, profile);
  return soffit
    ? { ...profile, boxTop: soffit.bottom - soffitMoldingDrop(soffit.molding, profile) }
    : profile;
}

/** Return the molding used above a run. */
export function runMolding(wall, run, profile) {
  const soffit = profile
    ? governingSoffit(wall, run, profile)
    : soffitOverRun(wallViewForRun(wall, run), run);
  return soffit?.molding ?? 'crown';
}

/** Return soffit collisions for a run's current resolved box. */
export function soffitConflicts(wall, run) {
  const runRight = run.x + run.width;
  return soffitsOn(wall, wallSideOf(run)).flatMap((soffit) => {
    const overlap = Math.min(runRight, soffit.x + soffit.width) - Math.max(run.x, soffit.x);
    return overlap > SPAN_EPSILON && run.z + run.height > soffit.bottom
      ? [{ code: 'soffit-conflict', soffitId: soffit.id }]
      : [];
  });
}

/** Resolve a run anchor against the requested side of a soffit. */
export function soffitAnchorDatum(view, anchor, side) {
  const soffit = soffitsOn(view).find((candidate) => candidate.id === anchor.soffitId);
  if (!soffit) return null;
  const offset = anchor.offset ?? 0;
  return side === 'left'
    ? soffit.x + soffit.width + offset
    : soffit.x - offset;
}

/** Choose the default exposed-end treatment beside a soffit. */
export function soffitEndType(wall, run, side, anchor, settings) {
  const view = wallViewForRun(wall, run);
  const soffit = soffitsOn(view).find((candidate) => candidate.id === anchor.soffitId);
  if (!soffit) return 'end_panel';
  const soffitEdge = side === 'left' ? soffit.x + soffit.width : soffit.x;
  const adjacent = (view.runs ?? []).some((candidate) => {
    if (candidate.id === run.id || soffitOverRun(view, candidate)?.id !== soffit.id) return false;
    const candidateEdge = side === 'left'
      ? candidate.x + candidate.width
      : candidate.x;
    return Math.abs(candidateEdge - soffitEdge) <= settings.adjacentRunGap;
  });
  return adjacent ? 'filler' : 'end_panel';
}

function nearestWallAnchor(room, wall, x, side, distance) {
  const datumKey = side === 'left' ? 'b' : 'a';
  const matches = landingsOn(room, wall)
    .map((landing) => ({ landing, distance: Math.abs(x - landing[datumKey]) }))
    .filter((entry) => entry.distance <= distance)
    .sort((a, b) => a.distance - b.distance);
  return matches[0]
    ? { to: 'wall', wallId: matches[0].landing.wallId, offset: 0 }
    : false;
}

/** Create a persisted soffit shape from a draw gesture. */
export function createSoffit({ x, width, bottomZ }, { settings, room, wall }) {
  const left = roundTo(x, 0.5);
  const right = roundTo(x + width, 0.5);
  const snapDistance = settings.cornerSnapDistance
    ?? DEFAULT_PREFS.cornerSnapDistance;
  const length = wallLength(wall);
  const leftAnchor = Math.abs(left) <= snapDistance
    ? { to: 'end', offset: 0 }
    : nearestWallAnchor(room, wall, left, 'left', snapDistance);
  const rightAnchor = Math.abs(right - length) <= snapDistance
    ? { to: 'end', offset: 0 }
    : nearestWallAnchor(room, wall, right, 'right', snapDistance);
  return {
    id: uuid(),
    wallSide: wall.side ?? 'front',
    x: left,
    width: right - left,
    bottom: roundTo(bottomZ, 0.5),
    depth: settings.defaultSoffitDepth,
    molding: settings.defaultSoffitMolding,
    anchors: { left: leftAnchor, right: rightAnchor },
  };
}

/** Validate a soffit against its wall bounds and peers. */
export function validateSoffitPlacement(view, soffit) {
  if (!(soffit.width > 0) || !(soffit.depth > 0)
    || !(soffit.bottom > 0) || !(soffit.bottom < view.height)) {
    return { ok: false, reason: 'out-of-bounds' };
  }
  const right = soffit.x + soffit.width;
  const overlaps = soffitsOn(view, wallSideOf(soffit)).some((candidate) => (
    candidate.id !== soffit.id
    && Math.min(right, candidate.x + candidate.width) - Math.max(soffit.x, candidate.x)
      > SPAN_EPSILON
  ));
  return overlaps
    ? { ok: false, reason: 'soffit-overlap' }
    : { ok: true, reason: null };
}
