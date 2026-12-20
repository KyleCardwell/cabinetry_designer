import { clamp, wallLength } from './geometry.js';
import { rootItems } from './grid.js';
import { ATTACH_AT, LINE_FROM, lineX } from './layoutLines.js';
import { runScene } from './runScene.js';
import { wallSideOf, wallViewForRun } from './wallSides.js';

const SECTION_KEYS = new Set(['id', 'wallId', 'wallSide', 'from', 'value', 'look', 'cell']);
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
