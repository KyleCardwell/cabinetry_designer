import { v4 as uuid } from 'uuid';
import { CABINET_TYPE_IDS } from './constants.js';
import { wallCrownLine } from './crownLines.js';
import { gridFromItems } from './grid.js';
import { setGridCellKind, setGridRegionFields, setGridTrackSize, splitGridCell } from './cellTree.js';
import { resolveProfile } from './profile.js';
import { defaultsForType } from './runDefaults.js';
import { wallLength } from './geometry.js';
import { roundTo } from './units.js';
import { wallSideOf } from './wallSides.js';

export const ASSEMBLY_PRESETS = ['hood'];
export const ASSEMBLY_REGION_KINDS = ['canopy', 'apron', 'pilaster', 'corbel', 'panel', 'void', 'cabinet'];
export const REGION_FINISHED = ['front', 'three', 'four'];
export const REGION_BUILT_BY = ['shop', 'stone', 'others', 'drawing'];
export const REGION_SHAPES = ['sloped'];

/** Blank finished sides: four on an island (zero-thickness) wall, three elsewhere (AS1.1). */
export function regionFinished(leaf, wall) {
  return leaf?.finished ?? (wall?.thickness === 0 ? 'four' : 'three');
}
export function regionBuiltBy(leaf) { return leaf?.builtBy ?? 'shop'; }
export function isAssembly(run) { return run?.assembly != null; }

/** Uncovered island-hood back spans, measured from the opposite face's left end (AS3.2). */
export function openBackSpans(wall, run) {
  const source = wall?.sideSource ?? wall;
  if (source?.thickness !== 0 || run?.assembly?.preset !== 'hood') return [];
  let spans = [{ x: wallLength(source) - run.x - run.width, width: run.width }];
  for (const other of source.runs ?? []) {
    if (wallSideOf(other) === wallSideOf(run)
      || Math.min(run.z + run.height, other.z + other.height) - Math.max(run.z, other.z) <= FIT_EPSILON) continue;
    spans = spans.flatMap(({ x, width }) => {
      const end = x + width;
      if (other.x >= end || other.x + other.width <= x) return [{ x, width }];
      return [
        { x, width: Math.min(end, other.x) - x },
        { x: Math.max(x, other.x + other.width), width: end - Math.max(x, other.x + other.width) },
      ].filter(({ width }) => width > FIT_EPSILON);
    });
  }
  return spans;
}

/** Build a preset; placement and joining are handled by the caller. */
export function createAssemblyRun({ preset, centerX }, { settings, room, wall }) {
  if (!ASSEMBLY_PRESETS.includes(preset)) return null;
  const id = uuid();
  const leafId = uuid();
  let grid = gridFromItems(id, [{ id: leafId, kind: 'cabinet', width: null }]);
  grid = splitGridCell(grid, leafId, 'down', 2, uuid);
  const stack = grid.cells[0].node;
  grid = setGridCellKind(grid, leafId, 'canopy', true);
  grid = setGridRegionFields(grid, leafId, { shape: { type: 'sloped' } });
  grid = setGridCellKind(grid, stack.cells[1].node.id, 'apron', true);
  grid = setGridTrackSize(grid, stack.rows[1].id, 6);
  const profile = { ...resolveProfile(settings, room, wall),
    crownTop: wallCrownLine(room, wall, settings).height, upperClearance: 36 };
  return {
    id, cabinetTypeId: CABINET_TYPE_IDS.UPPER, assembly: { preset },
    x: roundTo(centerX, 0.5) - 24, width: 48,
    ...defaultsForType(CABINET_TYPE_IDS.UPPER, settings, profile), depth: 22,
    heightMode: 'auto', overrides: { upperClearance: 36 },
    autoCount: false, maxCabinetWidth: null, bottom: [],
    ends: { left: { type: 'none', width: null }, right: { type: 'none', width: null } },
    anchors: { left: false, right: false }, wallSide: wall?.side ?? 'front', grid,
  };
}

const HOOD_WIDTH = 48;
const HOOD_MIN_WIDTH = 24;
const FIT_EPSILON = 1e-6;

/**
 * Fit a new hood between the nearest runs (same face, overlapping heights) or wall ends (AS3.1).
 * Between two runs it fills the space; at a wall end it fills up to 48, otherwise starts at 48,
 * centered on the click and kept inside. The caller joins it to touching runs.
 * Returns null when the space is under 24 (or the click is inside another run).
 */
export function fitAssemblyRun(run, centerX, wall, wallLength) {
  const top = run.z + run.height;
  const side = wallSideOf(run);
  const blockers = (wall?.runs ?? []).filter((other) => other.id !== run.id && wallSideOf(other) === side
    && Math.min(top, other.z + other.height) - Math.max(run.z, other.z) > FIT_EPSILON);
  if (blockers.some((other) => centerX > other.x + FIT_EPSILON && centerX < other.x + other.width - FIT_EPSILON)) {
    return null;
  }
  const leftRunEdge = Math.max(-Infinity, ...blockers.filter((other) => other.x + other.width <= centerX + FIT_EPSILON)
    .map((other) => other.x + other.width));
  const rightRunEdge = Math.min(Infinity, ...blockers.filter((other) => other.x >= centerX - FIT_EPSILON)
    .map((other) => other.x));
  const left = Math.max(0, leftRunEdge);
  const right = Math.min(wallLength, rightRunEdge);
  const space = right - left;
  if (space < HOOD_MIN_WIDTH - FIT_EPSILON) return null;
  if ((leftRunEdge >= 0 && rightRunEdge <= wallLength) || space <= HOOD_WIDTH + FIT_EPSILON) {
    return { ...run, x: left, width: space,
      anchors: { left: left <= FIT_EPSILON, right: right >= wallLength - FIT_EPSILON } };
  }
  const x = Math.min(Math.max(roundTo(centerX, 0.5) - HOOD_WIDTH / 2, left), right - HOOD_WIDTH);
  return { ...run, x, width: HOOD_WIDTH, anchors: { left: false, right: false } };
}
