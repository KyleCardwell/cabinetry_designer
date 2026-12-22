import { v4 as uuid } from 'uuid';
import { CABINET_TYPE_IDS } from './constants.js';
import { wallCrownLine } from './crownLines.js';
import { gridFromItems } from './grid.js';
import { setGridCellKind, setGridTrackSize, splitGridCell } from './cellTree.js';
import { resolveProfile } from './profile.js';
import { defaultsForType } from './runDefaults.js';
import { roundTo } from './units.js';

export const ASSEMBLY_PRESETS = ['hood'];
export const ASSEMBLY_REGION_KINDS = ['canopy', 'apron', 'pilaster', 'corbel', 'panel', 'void', 'cabinet'];
export const REGION_FINISHED = ['front', 'three', 'four'];
export const REGION_BUILT_BY = ['shop', 'stone', 'others', 'drawing'];

export function regionFinished(leaf) { return leaf?.finished ?? 'three'; }
export function regionBuiltBy(leaf) { return leaf?.builtBy ?? 'shop'; }
export function isAssembly(run) { return run?.assembly != null; }

/** Build a preset; placement and joining are handled by the caller. */
export function createAssemblyRun({ preset, centerX }, { settings, room, wall }) {
  if (!ASSEMBLY_PRESETS.includes(preset)) return null;
  const id = uuid();
  const leafId = uuid();
  let grid = gridFromItems(id, [{ id: leafId, kind: 'cabinet', width: null }]);
  grid = splitGridCell(grid, leafId, 'down', 2, uuid);
  const stack = grid.cells[0].node;
  grid = setGridCellKind(grid, leafId, 'canopy', true);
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
