import { v4 as uuid } from 'uuid';
import { current, isDraft } from '@reduxjs/toolkit';
import { DEFAULT_SETTINGS, PINNABLE_KINDS } from '../../model/constants.js';
import { runBelowBox } from '../../model/bottoms.js';
import { effectiveSettings } from '../../model/effectiveSettings.js';
import { DEFAULT_DOOR_STYLE, DOOR_DESIGNS } from '../../model/doorStyles.js';
import { BUILT_IN_PULLS } from '../../model/pulls.js';
import { BUILT_IN_SLIDES } from '../../model/slides.js';
import { DEFAULT_VENDORS } from '../../model/vendors.js';
import { gridLeaves, runItems, updateRootItem } from '../../model/grid.js';
import { placedAt } from '../../model/layoutLines.js';
import { splitOptionsForRun } from '../../model/placement.js';
import { recessEndType } from '../../model/recesses.js';
import { heldLandingCorner, holdLandedWalls } from '../../model/landings.js';
import {
  compensateRuns,
  resolveWall,
  syncRoom,
} from '../../model/room.js';
import {
  resolveSoffitSpan,
  validateSoffitPlacement,
} from '../../model/soffits.js';
import {
  wallSideOf,
  wallSideView,
  wallViewForRun,
} from '../../model/wallSides.js';

export function copySettings(settings = DEFAULT_SETTINGS) {
  return {
    ...settings,
    defaultProfile: { ...settings.defaultProfile },
    defaultEnds: { ...settings.defaultEnds },
    teamDoorStyle: structuredClone(settings.teamDoorStyle ?? DEFAULT_DOOR_STYLE),
    vendors: structuredClone(settings.vendors ?? DEFAULT_VENDORS),
    doorDesigns: structuredClone(settings.doorDesigns ?? DOOR_DESIGNS),
    pulls: structuredClone(settings.pulls ?? BUILT_IN_PULLS),
    slides: structuredClone(settings.slides ?? BUILT_IN_SLIDES),
    accessories: structuredClone(settings.accessories ?? []),
    sectionProfiles: structuredClone(settings.sectionProfiles ?? []),
    shapes: structuredClone(settings.shapes ?? []),
  };
}

export function withoutAuto(end) {
  const { auto, ...manualEnd } = end;
  void auto;
  return manualEnd;
}

export function createWall(name = '', y = 0, length = 144, values = {}) {
  return {
    id: values.id ?? uuid(),
    name: values.name ?? name,
    numberOverride: values.numberOverride ?? null,
    elevationForced: values.elevationForced ?? false,
    x1: values.x1 ?? 0,
    y1: values.y1 ?? y,
    x2: values.x2 ?? length,
    y2: values.y2 ?? y,
    height: values.height ?? 96,
    thickness: values.thickness ?? DEFAULT_SETTINGS.wallThickness,
    thicknessOverride: values.thicknessOverride !== undefined ? values.thicknessOverride
      : (Number.isFinite(values.thickness) && values.thickness !== DEFAULT_SETTINGS.wallThickness
        ? values.thickness : null),
    flipped: values.flipped ?? false,
    connections: values.connections ?? { start: null, end: null },
    endPanels: values.endPanels ?? { start: null, end: null },
    landings: values.landings ?? { start: null, end: null },
    profile: values.profile ?? {},
    runs: values.runs ?? [],
    openings: values.openings ?? [],
    soffits: values.soffits ?? [],
  };
}

export function createRoom(name = 'Room 1', settings = DEFAULT_SETTINGS, id = uuid()) {
  void settings;
  return {
    id,
    name,
    profile: {},
    partNumberStart: 1,
    partNumberOverrides: {},
    reportParts: {},
    reportNote: '',
    wallOrder: [],
    walls: [],
  };
}

export function settingsFor(state, room) {
  return effectiveSettings(state, room);
}

/** A manual addition or split takes ownership of cabinets in its placed-column segment. */
export function clearSegmentAutoAdded(state, location, cellId) {
  const { room, wall, run } = location;
  const items = runItems(run);
  const index = items.findIndex((item) => item.id === cellId
    || (item.grid && gridLeaves(item.grid).some((leaf) => leaf.id === cellId)));
  if (index < 0) return;
  const { pinTargets } = splitOptionsForRun(room, wall, run, settingsFor(state, room));
  const boundary = (item) => PINNABLE_KINDS.has(item.kind) && placedAt(item)
    && Number.isFinite(pinTargets?.[item.id]);
  let first = index;
  let last = index;
  if (!boundary(items[index])) {
    while (first > 0 && !boundary(items[first - 1])) first -= 1;
    while (last < items.length - 1 && !boundary(items[last + 1])) last += 1;
  }
  for (const item of items.slice(first, last + 1)) {
    if (item.kind === 'cabinet' && item.autoAdded !== undefined) {
      run.grid = updateRootItem(run.grid, item.id, { autoAdded: undefined });
    }
  }
}

export function roomIndexFor(state, roomId) {
  return state.rooms.findIndex((room) => room.id === (roomId ?? state.activeRoomId));
}

export function roomFor(state, roomId) {
  return state.rooms[roomIndexFor(state, roomId)] ?? null;
}

export function wallLocation(state, payload = {}) {
  const roomIndex = roomIndexFor(state, payload.roomId);
  if (roomIndex === -1) return null;
  const room = state.rooms[roomIndex];
  const targetId = payload.wallId ?? payload.id ?? state.activeWallId;
  const wallIndex = room.walls.findIndex((wall) => wall.id === targetId);
  if (wallIndex === -1) return null;
  return { roomIndex, room, wallIndex, wall: room.walls[wallIndex] };
}

export function runLocation(state, payload) {
  const location = wallLocation(state, payload);
  if (!location) return null;
  const runIndex = location.wall.runs.findIndex((run) => run.id === payload.runId);
  return runIndex === -1
    ? null
    : { ...location, runIndex, run: location.wall.runs[runIndex] };
}

export function openingLocation(state, payload) {
  const location = wallLocation(state, payload);
  if (!location) return null;
  const openingIndex = (location.wall.openings ?? [])
    .findIndex((opening) => opening.id === payload.openingId);
  return openingIndex === -1
    ? null
    : {
        ...location,
        openingIndex,
        opening: location.wall.openings[openingIndex],
      };
}

export function soffitLocation(state, payload) {
  const location = wallLocation(state, payload);
  if (!location) return null;
  const soffitIndex = (location.wall.soffits ?? [])
    .findIndex((soffit) => soffit.id === payload.soffitId);
  return soffitIndex === -1
    ? null
    : {
        ...location,
        soffitIndex,
        soffit: location.wall.soffits[soffitIndex],
      };
}

export const RECESS_KEYS = [
  'label', 'kind', 'width', 'bottom', 'height', 'depth', 'offset', 'offsetFrom', 'offsetAnchor', 'molding',
];

export function recessLocation(state, payload) {
  const location = wallLocation(state, payload);
  if (!location) return null;
  const recessIndex = (location.wall.recesses ?? [])
    .findIndex((recess) => recess.id === payload.recessId);
  return recessIndex === -1
    ? null
    : { ...location, recessIndex, recess: location.wall.recesses[recessIndex] };
}

/** The side view a recess is validated in (SPEC-38). */
export function recessView(room, wall, recess) {
  return wallSideView(resolveWall(room, wall), wallSideOf(recess));
}

/** Re-pick the ends a run has anchored to recesses (all, or one recess's) after where it sits changes. */
export function refreshRecessEnds(wall, run, recessId = null) {
  for (const side of ['left', 'right']) {
    const anchor = run.anchors?.[side];
    if (anchor?.to !== 'recess' || (recessId && anchor.recessId !== recessId)) continue;
    run.ends[side] = { type: recessEndType(wallViewForRun(wall, run), run, side), width: null };
  }
}

export function resolvedSoffitCandidate(room, wall, soffit) {
  const resolvedWall = resolveWall(room, wall);
  const view = {
    ...wallSideView(resolvedWall, soffit.wallSide),
    length: resolvedWall.length,
  };
  const span = resolveSoffitSpan(room, view, soffit);
  const candidate = { ...soffit, ...span };
  return validateSoffitPlacement(view, candidate).ok ? candidate : null;
}

export function syncRoomAt(state, roomIndex) {
  // Profile stretching clones geometry; pass plain settings rather than Immer proxies.
  const room = state.rooms[roomIndex];
  const settings = settingsFor(state, room);
  state.rooms[roomIndex] = syncRoom(room, isDraft(settings) ? current(settings) : settings);
}

/**
 * Apply a change that can alter what hangs below a run's box (face frame drop, parts below), then
 * sync. A manual-height run not stacked on another keeps its lowest edge where it was: the box moves
 * up (or down) and gets shorter (or taller) by the change, so a face frame upper's typed bottom is
 * the frame's bottom, as for auto runs (Kyle 2026-11-27).
 */
export function keepManualBottoms(state, roomIndex, mutate) {
  const manual = (run) => run.heightMode === 'manual' && !run.stack?.below;
  const before = new Map(state.rooms[roomIndex].walls.flatMap((wall) => wall.runs)
    .filter(manual).map((run) => [run.id, runBelowBox(run)]));
  mutate();
  syncRoomAt(state, roomIndex);
  let moved = false;
  for (const run of state.rooms[roomIndex].walls.flatMap((wall) => wall.runs)) {
    if (!before.has(run.id) || !manual(run)) continue;
    const change = runBelowBox(run) - before.get(run.id);
    if (Math.abs(change) <= 1e-9) continue;
    run.z += change;
    run.height -= change;
    moved = true;
  }
  if (moved) syncRoomAt(state, roomIndex);
}

export function setCompensatedWalls(state, roomIndex, walls) {
  const oldRoom = state.rooms[roomIndex];
  const result = holdLandedWalls(oldRoom, { ...oldRoom, walls });
  if (!result.ok) {
    state.message = result.message;
    const corner = heldLandingCorner(oldRoom, { ...oldRoom, walls });
    state.messageAction = corner ? {
      message: result.message,
      label: 'Make corner',
      kind: 'make-corner',
      payload: { roomId: oldRoom.id, ...corner, move: 'host' },
    } : null;
    return false;
  }
  state.rooms[roomIndex] = compensateRuns(oldRoom, { ...oldRoom, walls: result.walls });
  syncRoomAt(state, roomIndex);
  return true;
}

export const STYLE_FIELD_KEYS = ['cabinetStyleId', 'beadWidth'];

/**
 * Copy only `keys` whose values are set (not null/undefined) and pass `accept`.
 * Returns null when nothing is left, which clears the stored field.
 */
export function cleanPartial(value, keys, accept = () => true) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const entries = keys
    .map((key) => [key, value[key]])
    .filter(([, entry]) => entry !== null && entry !== undefined && accept(entry));
  return entries.length === 0 ? null : Object.fromEntries(entries);
}

export function cleanEndValue(value, types) {
  if (value === null || value === 'none') return value;
  if (!value || !types.includes(value.type)
    || (value.type === 'return' && value.width !== undefined
      && !(Number.isFinite(value.width) && value.width > 0))) return undefined;
  return {
    type: value.type,
    ...(value.type === 'return' && value.width !== undefined ? { width: value.width } : {}),
  };
}

export function writeLeafEnd(leaf, key, side, value) {
  if (value === null) {
    if (!leaf[key] || !Object.hasOwn(leaf[key], side)) return false;
    delete leaf[key][side];
    if (!Object.keys(leaf[key]).length) delete leaf[key];
  } else {
    leaf[key] ??= {};
    leaf[key][side] = value;
  }
  return true;
}

export function itemIndexFor(run, itemId) {
  return runItems(run).findIndex((item) => item.id === itemId);
}

export function clearTransientSelection(state) {
  state.selection = {
    runId: null,
    pieceId: null,
    openingId: null,
    soffitId: null,
    recessId: null,
    wallId: state.view === 'elevation' ? state.activeWallId : null,
  };
  state.facePath = null;
  state.interiorPath = null;
  state.interiorDivider = null;
}

export function activateRoom(state, room) {
  state.activeEndView = null;
  state.activeRoomId = room?.id ?? null;
  state.activeWallId = room?.walls[0]?.id ?? null;
  state.activeWallSide = 'front';
  if (room?.walls.length === 0) {
    state.view = 'plan';
    state.tool = 'wall';
  } else {
    state.tool = 'select';
  }
  clearTransientSelection(state);
}
