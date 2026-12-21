import { CABINET_TYPE_IDS, DEFAULT_PREFS } from './constants.js';
import { roundTo } from './units.js';
import { clamp, wallLength } from './geometry.js';
import { rootItems } from './grid.js';
import { ATTACH_AT, LINE_FROM, lineX } from './layoutLines.js';
import { runScene } from './runScene.js';
import { combinedGroups, elevationKey, elevationLeadKey, elevationLetters, faceKeyParts } from './topology.js';
import { wallSideOf, wallViewForRun } from './wallSides.js';

const SECTION_KEYS = new Set(['id', 'wallId', 'wallSide', 'from', 'value', 'look', 'cell', 'beyond']);
const CELL_KEYS = new Set(['runId', 'itemId', 'at', 'offset']);
const isObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const isId = (value) => typeof value === 'string' && value.length > 0;

/** The complete stored shape, including the optional root-column attachment. */
export function isSection(value) {
  return isObject(value) && Object.keys(value).every((key) => SECTION_KEYS.has(key))
    && isId(value.id) && isId(value.wallId)
    && (value.wallSide === undefined || value.wallSide === 'back')
    && LINE_FROM.includes(value.from) && Number.isFinite(value.value)
    && LINE_FROM.includes(value.look)
    && (value.beyond === undefined || value.beyond === false)
    && (value.cell === undefined || (isObject(value.cell)
      && Object.keys(value.cell).every((key) => CELL_KEYS.has(key))
      && isId(value.cell.runId) && isId(value.cell.itemId)
      && ATTACH_AT.includes(value.cell.at) && Number.isFinite(value.cell.offset)));
}

export function hasValidSections(room) {
  return room.sections === undefined || (Array.isArray(room.sections) && room.sections.length > 0
    && room.sections.every(isSection)
    && new Set(room.sections.map(({ id }) => id)).size === room.sections.length);
}

export function findSection(room, id) {
  return room?.sections?.find((section) => section.id === id) ?? null;
}

/** Inches from the section's own face's left end, clipped to that face. */
export function sectionX(section, length) {
  return clamp(lineX(section, length), 0, length);
}

/** The lettered elevation showing this face, falling back to the wall's opposite face. */
export function sectionHost(room, section) {
  if (!room.walls.some(({ id }) => id === section.wallId)) return null;
  const letters = elevationLetters(room);
  const own = wallSideOf(section);
  for (const side of [own, own === 'front' ? 'back' : 'front']) {
    const key = elevationLeadKey(room, elevationKey(section.wallId, side));
    if (letters.has(key)) return key;
  }
  return null;
}

/** Number by elevation, its constituent face order, then the position seen on that face. */
export function sectionNumbers(room) {
  if (!room?.sections?.length) return new Map();
  const hosts = [...elevationLetters(room).keys()];
  const groups = combinedGroups(room);
  const ranked = (room.sections ?? []).map((section) => {
    const host = sectionHost(room, section);
    const faces = groups.find(({ faces }) => faces[0] === host)?.faces ?? [host];
    const face = faces.find((key) => key && faceKeyParts(key).wallId === section.wallId
      && faceKeyParts(key).side === wallSideOf(section))
      ?? faces.find((key) => key && faceKeyParts(key).wallId === section.wallId);
    const wall = room.walls.find(({ id }) => id === section.wallId);
    const length = wall ? wallLength(wall) : 0;
    const x = sectionX(section, length);
    return { section, host: host === null ? hosts.length : hosts.indexOf(host),
      face: host === null ? 0 : faces.indexOf(face),
      x: face && faceKeyParts(face).side !== wallSideOf(section) ? length - x : x };
  });
  ranked.sort((a, b) => a.host - b.host || a.face - b.face || a.x - b.x);
  return new Map(ranked.map(({ section }, i) => [section.id, i + 1]));
}

function cellPoint(room, section, cell, settings) {
  const wall = room.walls.find((candidate) => candidate.id === section.wallId);
  const run = wall?.runs.find((candidate) => candidate.id === cell.runId
    && wallSideOf(candidate) === wallSideOf(section));
  const item = run?.grid && rootItems(run.grid).find((candidate) => candidate.id === cell.itemId);
  if (!item || !['cabinet', 'void'].includes(item.kind) || !ATTACH_AT.includes(cell.at)) return null;
  const piece = runScene(room, wallViewForRun(wall, run), run, settings).result.pieces
    .find((candidate) => candidate.id === item.id);
  return piece ? piece.x + ({ left: 0, center: 0.5, right: 1 })[cell.at] * piece.width : null;
}

/** The offset that attaches to a root column without moving the section. */
export function sectionCellAt(room, section, cell, settings) {
  const point = cellPoint(room, section, cell, settings);
  if (point === null) return null;
  const wall = room.walls.find((candidate) => candidate.id === section.wallId);
  return sectionX(section, wallLength(wall)) - point;
}

/** Follow drawn columns only after all room placement and sizing have finished. */
export function syncSections(room, settings) {
  if (!room.sections) return room;
  let changed = false;
  const sections = room.sections.flatMap((section) => {
    const wall = room.walls.find((candidate) => candidate.id === section.wallId);
    if (!wall) {
      changed = true;
      return [];
    }
    if (!section.cell) return [section];
    const point = cellPoint(room, section, section.cell, settings);
    if (point === null) {
      const { cell, ...detached } = section;
      void cell;
      changed = true;
      return [detached];
    }
    const x = point + section.cell.offset;
    const value = section.from === 'left' ? x : wallLength(wall) - x;
    if (value === section.value) return [section];
    changed = true;
    return [{ ...section, value }];
  });
  if (!changed && sections.length) return room;
  const next = { ...room };
  if (sections.length) next.sections = sections;
  else delete next.sections;
  return next;
}

/** Root cabinets and open spaces, at their drawn positions on one face. */
export function sectionColumns(room, wall, side, settings) {
  return (wall.sideSource ?? wall).runs.filter((run) => wallSideOf(run) === side).flatMap((run) => {
    const roots = new Map(rootItems(run.grid).filter(({ kind }) => ['cabinet', 'void'].includes(kind))
      .map((item) => [item.id, item]));
    return runScene(room, wallViewForRun(wall, run), run, settings).result.pieces
      .filter(({ id }) => roots.has(id)).map((piece) => ({
        runId: run.id, itemId: piece.id, x: piece.x, width: piece.width,
        label: roots.get(piece.id).kind === 'void' ? 'Open space'
          : ({ [CABINET_TYPE_IDS.BASE]: 'Base cabinet', [CABINET_TYPE_IDS.UPPER]: 'Upper cabinet',
            [CABINET_TYPE_IDS.TALL]: 'Tall cabinet' })[run.cabinetTypeId] ?? 'Cabinet',
      }));
  });
}

/** Snap to a cabinet center first, then the room-line increment, within the wall. */
export function sectionSnapX(room, wall, side, x, settings, { tolerance = 0 } = {}) {
  const centers = sectionColumns(room, wall, side, settings)
    .map((column) => column.x + column.width / 2)
    .filter((center) => Math.abs(center - x) <= tolerance)
    .sort((a, b) => Math.abs(a - x) - Math.abs(b - x));
  return clamp(centers[0] ?? roundTo(x, settings.openingSnap ?? DEFAULT_PREFS.openingSnap), 0, wallLength(wall));
}

/** The clicked run owns the attachment; fillers and panels use its nearest root cabinet. */
export function sectionAt(room, wall, side, rawX, settings, { tolerance, runId } = {}) {
  const x = sectionSnapX(room, wall, side, rawX, settings, { tolerance });
  const length = wallLength(wall);
  const from = x <= length / 2 ? 'left' : 'right';
  const section = { wallId: wall.id, from, value: from === 'left' ? x : length - x, look: 'left',
    ...(side === 'back' ? { wallSide: 'back' } : {}) };
  const distance = (column) => Math.max(column.x - rawX, rawX - column.x - column.width, 0);
  const column = runId && sectionColumns(room, wall, side, settings)
    .filter((column) => column.runId === runId).sort((a, b) => distance(a) - distance(b))[0];
  if (column) section.cell = { runId, itemId: column.itemId, at: 'center',
    offset: x - column.x - column.width / 2 };
  return section;
}
