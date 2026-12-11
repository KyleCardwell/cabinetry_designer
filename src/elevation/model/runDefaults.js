import { v4 as uuid } from 'uuid';
import { CABINET_TYPE_IDS, DEFAULT_SETTINGS } from './constants.js';
import { wallCrownLine } from './crownLines.js';
import { bandsCompatible, cornerAt } from './corners.js';
import { clamp, wallFrame } from './geometry.js';
import { gridFromItems } from './grid.js';
import { landingsOn } from './landings.js';
import { runsConflict } from './overlap.js';
import {
  counterTop,
  moldingStack,
  resolveProfile,
} from './profile.js';
import { recessEdges, recessEndType, recessForSpan } from './recesses.js';
import { syncAutoItems } from './splitRun.js';
import { soffitEndType, soffitsOn } from './soffits.js';
import { outerBottom, outerTop } from './stacks.js';
import { roundTo } from './units.js';
import { wallSideOf } from './wallSides.js';

/** Infer a run's cabinet type from its drawn vertical range. */
export function inferRunType(bottomZ, topZ) {
  if (bottomZ < 24 && topZ > 60) return CABINET_TYPE_IDS.TALL;
  if (bottomZ < 24) return CABINET_TYPE_IDS.BASE;
  return CABINET_TYPE_IDS.UPPER;
}

/**
 * Return default box geometry from a resolved height profile.
 *
 * @param {number} typeId
 * @param {object} settings
 * @param {object} [profile]
 * @returns {{z:number,height:number,depth:number}}
 */
export function defaultsForType(typeId, settings, profile = settings.defaultProfile) {
  const boxTop = profile.crownTop - moldingStack(profile);
  if (typeId === CABINET_TYPE_IDS.BASE) {
    return {
      z: profile.toeKickHeight,
      height: profile.baseBoxHeight,
      depth: settings.baseDepth,
    };
  }
  if (typeId === CABINET_TYPE_IDS.TALL) {
    return {
      z: profile.toeKickHeight,
      height: boxTop - profile.toeKickHeight,
      depth: settings.tallDepth,
    };
  }
  const z = counterTop(profile) + profile.upperClearance;
  return { z, height: boxTop - z, depth: settings.upperDepth };
}

/** Whether a run end has no anchor or band-compatible adjacent run (AO2). */
export function isFreeRunEnd(wall, run, side, settings) {
  return !run.anchors?.[side] && !wall?.runs.some((candidate) => (
    (!run.id || candidate.id !== run.id)
    && bandsCompatible(run.cabinetTypeId, candidate)
    && Math.min(
      Math.abs((side === 'left' ? run.x : run.x + run.width) - candidate.x),
      Math.abs((side === 'left' ? run.x : run.x + run.width) - (candidate.x + candidate.width)),
    ) <= settings.adjacentRunGap
  ));
}

/**
 * Create a run from drawn bounds and room/wall context.
 *
 * @param {{x:number,width:number,bottomZ:number,topZ:number}} bounds
 * @param {{settings:object,room:object,wall:object}} ctx
 * @returns {object}
 */
export function createRun({ x, width, bottomZ, topZ }, ctx) {
  const { settings, room, wall, exactEdges = {} } = ctx;
  const cabinetTypeId = inferRunType(bottomZ, topZ);
  const profile = { ...resolveProfile(settings, room, wall), crownTop: wallCrownLine(room, wall, settings).height };
  const typeDefaults = defaultsForType(cabinetTypeId, settings, profile);
  const length = wall ? wallFrame(room, wall).length : Number.POSITIVE_INFINITY;
  const maxRunOverhang = settings.maxRunOverhang ?? DEFAULT_SETTINGS.maxRunOverhang;
  const minimumX = -maxRunOverhang;
  const maximumX = length + maxRunOverhang;
  const requestedX = roundTo(x, 0.5);
  const requestedWidth = roundTo(width, 0.5);
  const runX = clamp(exactEdges.left ?? requestedX, minimumX, maximumX);
  const runEnd = clamp(
    exactEdges.right ?? requestedX + requestedWidth,
    minimumX,
    maximumX,
  );
  const hasExactEdge = exactEdges.left !== undefined || exactEdges.right !== undefined;
  const runWidth = hasExactEdge ? runEnd - runX : Math.max(0, runEnd - runX);
  const edges = { left: runX, right: runX + runWidth };
  const corners = wall ? Object.fromEntries(['left', 'right'].map((side) => [
    side,
    cornerAt(room, wall, side),
  ])) : {};
  const heightMode = settings.snapHeightsToDefaults ? 'auto' : 'manual';
  // A default box that hits a run it overlaps means the run was drawn into a gap: keep the
  // drawn height, snapped to the top of the run below and the bottom of the run above.
  const overlapping = (wall?.runs ?? []).filter((run) => (
    wallSideOf(run) === (wall.side ?? 'front')
    && Math.min(run.x + run.width, edges.right) - Math.max(run.x, edges.left) > 1e-6
  ));
  const inGap = heightMode === 'auto' && overlapping.some((run) => runsConflict(
    run,
    { ...typeDefaults, cabinetTypeId, x: edges.left, width: runWidth },
  ));
  const snapTo = (value, lines) => lines.reduce((best, line) => (
    Math.abs(line - value) <= settings.cornerSnapDistance
      && (best === null || Math.abs(line - value) < Math.abs(best - value))
      ? line
      : best
  ), null);
  const gapBottom = snapTo(bottomZ, overlapping.map((run) => outerTop(wall, run, profile)))
    ?? roundTo(bottomZ, 0.5);
  const gapTop = snapTo(topZ, overlapping.map(outerBottom)) ?? roundTo(topZ, 0.5);
  const runTop = heightMode === 'auto' ? typeDefaults.z + typeDefaults.height : topZ;
  // Drawn inside a recess (within the corner snap), the run sits on it (SPEC-38).
  const recess = wall
    ? recessForSpan(wall, {
      left: edges.left, right: edges.right, bottom: bottomZ, top: topZ,
    }, settings.cornerSnapDistance)
    : null;
  const anchors = Object.fromEntries(['left', 'right'].map((side) => {
    const distance = side === 'left' ? Math.abs(edges.left) : Math.abs(length - edges.right);
    if (wall && distance <= settings.cornerSnapDistance) return [side, true];
    const landing = wall && landingsOn(room, wall).find((interval) => (
      Math.abs(edges[side] - (side === 'left' ? interval.b : interval.a))
        <= settings.cornerSnapDistance
    ));
    if (landing) return [side, { to: 'wall', wallId: landing.wallId }];
    const recessEdge = wall && recessEdges(wall).find((edge) => (
      Math.abs(edges[side] - edge.value) <= settings.cornerSnapDistance
    ));
    if (recessEdge) {
      return [side, { to: 'recess', recessId: recessEdge.recessId, edge: recessEdge.edge, offset: 0 }];
    }
    const soffit = wall
      && cabinetTypeId !== CABINET_TYPE_IDS.BASE
      && soffitsOn(wall).find((candidate) => (
        runTop > candidate.bottom
        && Math.abs(edges[side] - (side === 'left'
          ? candidate.x + candidate.width
          : candidate.x)) <= settings.cornerSnapDistance
      ));
    return [side, soffit
      ? { to: 'soffit', soffitId: soffit.id, offset: 0 }
      : false];
  }));
  const ends = Object.fromEntries(['left', 'right'].map((side) => {
    let type = settings.defaultEnds[side];
    if (anchors[side]?.to === 'wall') type = 'filler';
    else if (anchors[side]?.to === 'soffit') {
      type = soffitEndType(
        wall,
        { id: null, wallSide: wall.side },
        side,
        anchors[side],
        settings,
      );
    }
    else if (anchors[side]?.to === 'recess') {
      type = recessEndType(wall, {
        anchors,
        recessId: recess?.id,
        depth: typeDefaults.depth,
        wallSide: wall.side ?? 'front',
      }, side);
    }
    else if (anchors[side]) type = corners[side].type === 'inside' ? 'filler' : 'end_panel';
    else if (settings.autoEndPanelOnFreeEnd && isFreeRunEnd(
      wall, { x: runX, width: runWidth, cabinetTypeId, anchors }, side, settings,
    )) type = 'end_panel';
    return [side, { type, width: null }];
  }));
  const geometry = inGap
    ? { z: gapBottom, height: gapTop - gapBottom, depth: typeDefaults.depth }
    : heightMode === 'auto'
      ? typeDefaults
      : {
          z: roundTo(bottomZ, 0.5),
          height: roundTo(topZ - bottomZ, 0.5),
          depth: typeDefaults.depth,
        };

  const id = uuid();
  const run = {
    id,
    cabinetTypeId,
    x: runX,
    width: runWidth,
    ...geometry,
    ends,
    autoCount: true,
    maxCabinetWidth: null,
    grid: gridFromItems(id, []),
    heightMode: inGap ? 'manual' : heightMode,
    overrides: {},
    anchors,
    wallSide: wall?.side ?? 'front',
    ...(recess ? { recessId: recess.id } : {}),
  };

  return syncAutoItems(run, settings);
}
