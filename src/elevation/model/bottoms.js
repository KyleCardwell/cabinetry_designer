import { v4 as uuid } from 'uuid';
import { CABINET_TYPE_IDS, DEFAULT_PROFILE, DEFAULT_SETTINGS } from './constants.js';
import { sectionProfileBounds } from './sectionProfiles.js';
import { outlineBounds, sectionProfileOutline, transformOutline } from './sectionProfileOutline.js';

/** What can hang below a run, listed top to bottom in run.bottom. */
export const BOTTOM_PART_KINDS = ['light_rail', 'light_trough', 'panel', 'bottom_cap', 'corbels'];
/** How the doors meet a part below the run (REV-011). */
export const BOTTOM_PART_DOORS = ['cover', 'flush', 'visible'];
/** Parts the doors never cover. */
export const UNCOVERABLE_BOTTOM_PARTS = ['bottom_cap', 'corbels'];

export const LIGHT_RAIL_DEPTH = 3.25;
export const LIGHT_RAIL_THICKNESS = 0.75;

export const BOTTOM_PART_LABELS = {
  light_rail: 'Light rail',
  light_trough: 'Light trough',
  panel: 'Panel',
  bottom_cap: 'Bottom cap',
  corbels: 'Corbels',
};

const DEFAULT_DOORS = {
  light_rail: 'cover',
  light_trough: 'cover',
  panel: 'cover',
  bottom_cap: 'visible',
  corbels: 'visible',
};

/** Whether a value is a valid stored part below a run. */
export function isBottomPart(part) {
  return Boolean(part) && typeof part === 'object' && !Array.isArray(part)
    && typeof part.id === 'string'
    && BOTTOM_PART_KINDS.includes(part.kind)
    && (part.kind === 'light_rail' && part.height === undefined
      || typeof part.height === 'number' && Number.isFinite(part.height) && part.height > 0)
    && (part.kind === 'light_rail'
      ? (part.front === undefined || ['box', 'faces'].includes(part.front))
        && (part.profileId === undefined || part.profileId === null || typeof part.profileId === 'string')
        && (part.verify === undefined || part.verify === true)
      : !['front', 'profileId', 'verify'].some((key) => Object.hasOwn(part, key)))
    && BOTTOM_PART_DOORS.includes(part.doors)
    && !(part.doors === 'cover' && UNCOVERABLE_BOTTOM_PARTS.includes(part.kind));
}

/** A new part of one kind, at the shop's default height and door setting. */
export function createBottomPart(kind, settings) {
  if (kind === 'light_rail') return { id: uuid(), kind, doors: 'cover', front: 'box' };
  const heights = { ...DEFAULT_SETTINGS.bottomPartHeights, ...settings?.bottomPartHeights };
  return { id: uuid(), kind, height: heights[kind], doors: DEFAULT_DOORS[kind] };
}

/** Resolve a light rail's pick, own height, placement and verification. */
export function resolveLightRail(profile, settings, run, part) {
  const ownPick = Object.hasOwn(part, 'profileId') && part.profileId !== undefined;
  const profileId = (ownPick ? part.profileId : profile.lightRailProfileId) ?? null;
  const warnings = [];
  let picked = profileId === null ? null : (settings?.sectionProfiles ?? [])
    .find((entry) => entry.id === profileId && entry.kind === 'light_rail') ?? null;
  if (profileId !== null && !picked) warnings.push({ code: 'molding-profile-missing', slot: 'light_rail' });
  if (picked && !sectionProfileOutline(picked.geometry)) {
    warnings.push({ code: 'molding-profile-open', slot: 'light_rail' });
    picked = null;
  }
  const bounds = picked && sectionProfileBounds(picked);
  const front = part.front ?? (!run._frame && part.doors === 'flush' ? 'faces' : 'box');
  return {
    height: bounds ? bounds.maxY - bounds.minY : part.height ?? profile.lightRailHeight,
    front,
    doors: front === 'faces' ? (run._frame ? 'visible' : 'flush') : part.doors,
    profileId,
    verify: ownPick ? part.verify === true : profile.lightRailVerify === true,
    picked,
    warnings,
  };
}

export const partHeight = (run, part) => run._bottom?.[part.id]?.height ?? part.height;
export const partDoors = (run, part) => run._bottom?.[part.id]?.doors ?? part.doors;
export const partFront = (run, part) => run._bottom?.[part.id]?.front ?? part.front
  ?? (!run._frame && part.doors === 'flush' ? 'faces' : 'box');

/**
 * On a face frame upper these leading parts are the frame's bottom rail (SPEC-46.2.1).
 * Callers only use this for face frame runs; the style isn't checked here.
 */
export function frameBottomParts(run) {
  const result = { height: 0, doors: null, count: 0 };
  if (run.cabinetTypeId !== CABINET_TYPE_IDS.UPPER) return result;
  for (const part of run.bottom ?? []) {
    if (!['cover', 'flush'].includes(partDoors(run, part)) || UNCOVERABLE_BOTTOM_PARTS.includes(part.kind)) break;
    result.height += partHeight(run, part);
    result.doors ??= partDoors(run, part);
    result.count += 1;
  }
  return result;
}

/** The parts below a run, top to bottom, each with the z of its bottom edge. */
export function runBottomParts(run) {
  const { height, count } = frameBottomParts(run);
  const extra = run._frame ? Math.max(0, run._frame.drop - height) : 0;
  let top = run.z - extra;
  return (run.bottom ?? []).map((part, index) => {
    const height = partHeight(run, part);
    top -= height;
    return { ...part, height, doors: partDoors(run, part),
      ...(part.kind === 'light_rail' ? { front: partFront(run, part) } : {}),
      z: top, ...(run._frame && index < count ? { behind: true } : {}) };
  });
}

/** RS2: below-run sections use the doors/front and kind/shape tables in §1. */
export function bottomPartSections(run, { back, boxFront, faceFront }, settings) {
  const counts = new Map();
  return runBottomParts(run).flatMap((part) => {
    const { kind, z, height, behind } = part;
    const front = kind === 'light_rail'
      ? (partFront(run, part) === 'faces' ? faceFront : boxFront)
      : kind === 'bottom_cap' || (!run._frame && part.doors === 'flush') ? faceFront : boxFront;
    let from;
    switch (kind) {
      case 'light_rail': from = front - LIGHT_RAIL_DEPTH; break;
      case 'light_trough': from = back + 4; break;
      case 'bottom_cap':
      case 'panel': from = back; break;
      default: return [];
    }
    const count = (counts.get(kind) ?? 0) + 1;
    counts.set(kind, count);
    const top = z + height;
    const picked = kind === 'light_rail' && resolveLightRail(DEFAULT_PROFILE, settings, run, {
      ...part, profileId: run._bottom?.[part.id]?.profileId ?? part.profileId,
    }).picked;
    const loop = picked && sectionProfileOutline(picked.geometry);
    const outline = loop && transformOutline(loop, ([x, y]) => [front + x, top + y]);
    const bounds = outline && outlineBounds(outline);
    return [{
      piece: kind, z, height, back: from, front,
      ...(kind === 'light_rail' && height > LIGHT_RAIL_THICKNESS ? { outline: [
        [front - LIGHT_RAIL_THICKNESS, z, 0],
        [front, z, 0],
        [front, top, 0],
        [from, top, 0],
        [from, top - LIGHT_RAIL_THICKNESS, 0],
        [front - LIGHT_RAIL_THICKNESS, top - LIGHT_RAIL_THICKNESS, 0],
      ] } : {}),
      ...(bounds ? { outline, back: bounds.minX, front: bounds.maxX,
        z: bounds.minY, height: bounds.maxY - bounds.minY } : {}),
      ...(behind ? { behind: true } : {}),
      ...(count > 1 ? { idSuffix: `:${count}` } : {}),
    }];
  });
}

/** The total height of the parts below a run. */
export function runBottomHeight(run) {
  return (run.bottom ?? []).reduce((total, part) => total + partHeight(run, part), 0);
}

/** How far below the box an upper's clearance is measured to (SPEC-46.2.1). */
export function runBelowBox(run) {
  const extra = run._frame ? Math.max(0, run._frame.drop - frameBottomParts(run).height) : 0;
  return extra + runBottomHeight(run);
}

/**
 * REV-011: the bottom reveal the parts below a run give the cabinets at its bottom, or null for the
 * standard reveal. Covered parts count from the top down to the first part the doors don't cover.
 */
export function belowRunReveal(run, settings) {
  const parts = run.bottom ?? [];
  let covered = 0;
  for (const part of parts) {
    if (partDoors(run, part) !== 'cover') break;
    covered += partHeight(run, part);
  }
  if (covered > 0) {
    return -covered + (settings.belowRunOverhang ?? DEFAULT_SETTINGS.belowRunOverhang);
  }
  if (parts[0] && partDoors(run, parts[0]) === 'flush') {
    return settings.belowRunFlushReveal ?? DEFAULT_SETTINGS.belowRunFlushReveal;
  }
  return null;
}

/**
 * Where the parts below a run start and end along the wall: inside the run's end panels, unless the
 * doors stop flush above the parts (then they run under them). They always run under fillers.
 * `band` is the full span the parts would take ({ start, end }).
 */
export function bottomPartSpan(run, pieces, band, underEndPanels) {
  if (underEndPanels) return band;
  const left = pieces.find((piece) => piece.kind === 'end_panel' && piece.x <= run.x + 1e-6);
  const right = pieces.find((piece) => piece.kind === 'end_panel'
    && piece.x + piece.width >= run.x + run.width - 1e-6);
  return {
    start: left ? Math.max(band.start, left.x + left.width) : band.start,
    end: right ? Math.min(band.end, right.x) : band.end,
  };
}
