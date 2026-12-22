import { ASSEMBLY_REGION_KINDS, REGION_FINISHED, REGION_BUILT_BY, REGION_SHAPES } from './assemblies.js';
import { insertRootColumn, isNestedGrid, rehomeBlind, removeRootColumn, replaceRootItems,
  rootItems, updateRootItem } from './grid.js';
import { EXTEND_DIRECTIONS, isExtendTarget } from './extensions.js';
import { MAX_SPLIT, clampCount } from './split/treeEdits.js';

/** Maximum number of cells created by one split. */
export const MAX_CELL_SPLIT = MAX_SPLIT;

/** Directions accepted by splitGridCell. */
export const CELL_DIRECTIONS = ['across', 'down'];

/** Kinds a nested cell can be. */
const CELL_KINDS = ['cabinet', 'panel', 'void', 'shelves'];

/** Most floating shelves in one shelves cell. */
export const MAX_SHELVES = 12;

/** Which panels run through when a cell is wrapped. */
const WRAP_THROUGH = ['sides', 'top'];

/** Sides addGridPanel accepts. */
const PANEL_SIDES = ['left', 'right', 'above', 'below'];

const DEFAULT_SHELVES = { back: false };

const axisOf = (grid) => (grid.rows.length > 1 ? 'row' : 'col');
const trackKey = (axis) => (axis === 'row' ? 'rows' : 'cols');
const splitAxis = (direction) => (direction === 'down' ? 'row' : 'col');
const autoTrack = (id) => ({ id, size: null, sizeMode: 'auto' });
const ordered = (cells) => [...cells].sort((a, b) => a.row - b.row || a.col - b.col);
const shiftCells = (cells, axis, from, by) => cells.map((cell) => (
  cell[axis] >= from ? { ...cell, [axis]: cell[axis] + by } : cell));

function gridOf(id, cross, axis, tracks, nodes) {
  return {
    id,
    cols: axis === 'col' ? tracks : [cross],
    rows: axis === 'row' ? tracks : [cross],
    cells: nodes.map((node, index) => ({ col: axis === 'col' ? index : 0,
      row: axis === 'row' ? index : 0, colSpan: 1, rowSpan: 1, node })),
  };
}

function locate(grid, nodeId, depth = 0) {
  const axis = axisOf(grid);
  for (let cellIndex = 0; cellIndex < grid.cells.length; cellIndex += 1) {
    const cell = grid.cells[cellIndex];
    if (cell.node.id === nodeId) {
      return { parent: grid, cellIndex, cell, depth, axis,
        track: grid[trackKey(axis)][cell[axis]] };
    }
    if (isNestedGrid(cell.node)) {
      const found = locate(cell.node, nodeId, depth + 1);
      if (found) return found;
    }
  }
  return null;
}

function replaceNestedGrid(root, target, replacement) {
  function visit(grid, isRoot) {
    let cols = grid.cols;
    let changed = false;
    const cells = grid.cells.map((cell) => {
      let node = cell.node;
      if (node === target) node = replacement;
      else if (isNestedGrid(node)) node = visit(node, false);
      if (node === cell.node) return cell;
      changed = true;
      if (isRoot) {
        if (cols === grid.cols) cols = [...cols];
        cols[cell.col] = { ...cols[cell.col], id: `${node.id}:col` };
      }
      return { ...cell, node };
    });
    return changed ? { ...grid, cols, cells } : grid;
  }
  return visit(root, true);
}

function copiedStyle(leaf) {
  if (ASSEMBLY_REGION_KINDS.includes(leaf.kind) && leaf.kind !== 'cabinet') {
    return Object.fromEntries(['depth', 'align', 'styleId', 'baseUnder', 'finished', 'builtBy', 'shape']
      .filter((key) => Object.hasOwn(leaf, key))
      .map((key) => [key, leaf[key]]));
  }
  return {
    ...Object.fromEntries(['finished', 'builtBy', 'shape'].filter((key) => Object.hasOwn(leaf, key)).map((key) => [key, leaf[key]])),
    ...(Object.hasOwn(leaf, 'style') ? { style: leaf.style } : {}),
    ...(Object.hasOwn(leaf, 'blind') ? { blind: leaf.blind } : {}),
  };
}

function replaceCell(parent, cellIndex, node, renameColumn) {
  const cell = parent.cells[cellIndex];
  const cells = [...parent.cells];
  cells[cellIndex] = { ...cell, node };
  if (!renameColumn) return { ...parent, cells };
  const cols = [...parent.cols];
  cols[cell.col] = { ...cols[cell.col], id: `${node.id}:col` };
  return { ...parent, cols, cells };
}

function splitFlat(parent, found, count, makeId) {
  const { axis, cell, track } = found;
  const key = trackKey(axis);
  const newTracks = Array.from({ length: count - 1 }, () => autoTrack(makeId()));
  const tracks = [...parent[key]];
  tracks[cell[axis]] = { ...track, size: null, sizeMode: 'auto' };
  tracks.splice(cell[axis] + 1, 0, ...newTracks);
  const leaves = Array.from({ length: count - 1 }, () => (
    { id: makeId(), kind: cell.node.kind, ...copiedStyle(cell.node) }));
  const shifted = shiftCells(parent.cells, axis, cell[axis] + 1, count - 1);
  const additions = leaves.map((node, index) => (
    { ...cell, [axis]: cell[axis] + index + 1, node }));
  return { ...parent, [key]: tracks, cells: ordered([...shifted, ...additions]) };
}

function nestedSplit(leaf, direction, count, makeId) {
  const id = makeId();
  const cross = autoTrack(makeId());
  const tracks = Array.from({ length: count }, () => autoTrack(makeId()));
  const leaves = [leaf, ...Array.from({ length: count - 1 }, () => (
    { id: makeId(), kind: leaf.kind, ...copiedStyle(leaf) }))];
  return gridOf(id, cross, splitAxis(direction), tracks, leaves);
}

/** Finds a leaf or nested-grid node and describes its containing cell. */
export function findCell(grid, nodeId) {
  return locate(grid, nodeId);
}

/** Finds a leaf node, never a nested grid. */
export function findLeaf(grid, leafId) {
  const found = locate(grid, leafId);
  return found && !isNestedGrid(found.cell.node) ? found.cell.node : null;
}

function columnCell(grid, cellId) {
  return grid?.cells.find(({ node }) => node.id === cellId
    || (isNestedGrid(node) && locate(node, cellId)));
}

// Leaf metadata can contain identities too (interiors, accessories and shapes).
function copyColumnValue(value, makeId) {
  if (Array.isArray(value)) return value.map((entry) => copyColumnValue(entry, makeId));
  if (value === null || typeof value !== 'object') return value;
  return Object.fromEntries(Object.entries(value)
    .filter(([key]) => key !== 'blind')
    .map(([key, entry]) => [key, key === 'id' && makeId ? makeId() : copyColumnValue(entry, makeId)]));
}

function sameColumnValue(a, b) {
  if (Object.is(a, b)) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length
    && keys.every((key) => Object.hasOwn(b, key) && sameColumnValue(a[key], b[key]));
}

/** A detached root-column stack, including steps but excluding widths and blinds. */
export function columnLayoutOf(grid, cellId) {
  const cell = columnCell(grid, cellId);
  if (!cell) return null;
  const track = grid.cols[cell.col];
  return copyColumnValue({ node: cell.node,
    ...(track.top === undefined ? {} : { top: track.top }),
    ...(track.bottom === undefined ? {} : { bottom: track.bottom }),
  });
}

/** Paste onto a root column while preserving its identity and placement. */
export function pasteColumnLayout(grid, targetCellId, layout, makeId) {
  const cell = columnCell(grid, targetCellId);
  if (!cell || typeof layout?.node?.id !== 'string') return grid;
  if (!isNestedGrid(cell.node) && cell.node.kind !== 'cabinet') return grid;
  if (cell.node.id === layout.node.id
    && sameColumnValue(columnLayoutOf(grid, targetCellId), layout)) return grid;

  const contents = { ...layout.node };
  delete contents.id;
  const node = { id: cell.node.id, ...copyColumnValue(contents, makeId) };
  let next = updateRootItem(grid, cell.node.id, {
    top: copyColumnValue(layout.top), bottom: copyColumnValue(layout.bottom),
  });
  next = { ...next, cells: next.cells.map((entry) => entry.node.id === cell.node.id
    ? { ...entry, node } : entry) };
  return rehomeBlind(grid, next);
}

/** Splits a cabinet, panel or assembly region across or down without mutating the tree. */
export function splitGridCell(grid, leafId, direction, count, makeId) {
  if (!CELL_DIRECTIONS.includes(direction) || !Number.isFinite(count)) return grid;
  const found = locate(grid, leafId);
  if (!found || isNestedGrid(found.cell.node)
    || found.cell.node.kind === 'void'
    || !ASSEMBLY_REGION_KINDS.includes(found.cell.node.kind)) return grid;
  const total = clampCount(count, 2);
  if (found.depth === 0 && direction === 'across') {
    const items = rootItems(grid);
    const item = { ...items[found.cell.col], width: null };
    const additions = Array.from({ length: total - 1 }, () => (
      { id: makeId(), kind: found.cell.node.kind, width: null, ...copiedStyle(found.cell.node) }));
    items.splice(found.cell.col, 1, item, ...additions);
    return replaceRootItems(grid, items);
  }
  let next;
  if (found.depth > 0 && found.axis === splitAxis(direction)) {
    next = replaceNestedGrid(grid, found.parent, splitFlat(found.parent, found, total, makeId));
  } else {
    const node = nestedSplit(found.cell.node, direction, total, makeId);
    const parent = replaceCell(found.parent, found.cellIndex, node, found.depth === 0);
    next = found.depth === 0 ? parent : replaceNestedGrid(grid, found.parent, parent);
  }
  return rehomeBlind(grid, next);
}

function flattenInto(parent, owner, child) {
  const axis = axisOf(parent);
  const key = trackKey(axis);
  const at = owner.cell[axis];
  const tracks = [...parent[key]];
  tracks.splice(at, 1, ...child[key]);
  const offset = child[key].length - 1;
  const cells = shiftCells(parent.cells.filter((_, index) => index !== owner.cellIndex),
    axis, at + 1, offset);
  const inserted = child.cells.map((cell) => ({ ...cell, [axis]: cell[axis] + at }));
  return { ...parent, [key]: tracks, cells: ordered([...cells, ...inserted]) };
}

/** Removes a leaf and collapses or flattens one-cell nested grids. */
export function removeGridCell(grid, leafId) {
  const found = locate(grid, leafId);
  if (!found || isNestedGrid(found.cell.node)) return grid;
  if (found.depth === 0) return removeRootColumn(grid, leafId);
  const { parent, axis, cellIndex } = found;
  const key = trackKey(axis);
  const at = found.cell[axis];
  const tracks = parent[key].filter((_, index) => index !== at);
  const cells = shiftCells(parent.cells.filter((_, index) => index !== cellIndex), axis, at + 1, -1);
  let next;
  if (cells.length > 1) {
    next = replaceNestedGrid(grid, parent, { ...parent, [key]: tracks, cells: ordered(cells) });
  } else {
    const survivor = cells[0].node;
    const owner = locate(grid, parent.id);
    if (owner.parent !== grid && isNestedGrid(survivor)
      && axisOf(survivor) === axisOf(owner.parent)) {
      const flattened = flattenInto(owner.parent, owner, survivor);
      next = replaceNestedGrid(grid, owner.parent, flattened);
    } else {
      next = replaceNestedGrid(grid, parent, survivor);
    }
  }
  return rehomeBlind(grid, next);
}

/** Makes every track on a nested leaf's parent axis automatic. */
export function equalizeGridCells(grid, leafId) {
  const found = locate(grid, leafId);
  if (!found || found.depth === 0 || isNestedGrid(found.cell.node)) return grid;
  const key = trackKey(found.axis);
  let changed = false;
  const tracks = found.parent[key].map((track) => {
    if (track.size === null && track.sizeMode === 'auto') return track;
    changed = true;
    return { ...track, size: null, sizeMode: 'auto' };
  });
  if (!changed) return grid;
  return replaceNestedGrid(grid, found.parent, { ...found.parent, [key]: tracks });
}

/** Replaces a nested leaf's parent grid with that leaf. */
export function unsplitGridCell(grid, leafId) {
  const found = locate(grid, leafId);
  if (!found || found.depth === 0 || isNestedGrid(found.cell.node)) return grid;
  return rehomeBlind(grid, replaceNestedGrid(grid, found.parent, found.cell.node));
}

/** Sets any root or nested track to automatic or a positive manual size. */
export function setGridTrackSize(grid, trackId, size) {
  if (size !== null && !(typeof size === 'number' && Number.isFinite(size) && size > 0)) return grid;
  const sizeMode = size === null ? 'auto' : 'manual';
  return updateTrack(grid, trackId, (track) => Object.is(track.size, size) && track.sizeMode === sizeMode
    ? track : { ...track, size, sizeMode });
}

function replaceLeaf(grid, found, leaf) {
  const parent = replaceCell(found.parent, found.cellIndex, leaf, found.depth === 0);
  return found.depth === 0 ? parent : replaceNestedGrid(grid, found.parent, parent);
}

function cellLeaf(grid, leafId) {
  const found = locate(grid, leafId);
  if (!found || isNestedGrid(found.cell.node)) return null;
  return (CELL_KINDS.includes(found.cell.node.kind) || ASSEMBLY_REGION_KINDS.includes(found.cell.node.kind)) ? found : null;
}

/**
 * Changes a cell's kind, keeping id, depth, align and assembly shape. A void drops these; so does a former
 * panel, whose track also goes back to auto.
 */
export function setGridCellKind(grid, leafId, kind, assembly = false) {
  const found = cellLeaf(grid, leafId);
  if (!found || !(assembly ? ASSEMBLY_REGION_KINDS : CELL_KINDS).includes(kind) || found.cell.node.kind === kind) return grid;
  const leaf = found.cell.node;
  const wasPanel = !assembly && leaf.kind === 'panel';
  const next = { id: leaf.id, kind };
  if (assembly) {
    for (const key of ['finished', 'builtBy']) {
      if (Object.hasOwn(leaf, key)) next[key] = leaf[key];
    }
  }
  if ((kind === 'void' || kind === 'panel') && leaf.baseUnder === true) next.baseUnder = true;
  if (kind !== 'void' && !wasPanel) {
    if (Object.hasOwn(leaf, 'depth')) next.depth = leaf.depth;
    if (Object.hasOwn(leaf, 'align')) next.align = leaf.align;
    if (assembly && Object.hasOwn(leaf, 'shape')) next.shape = leaf.shape;
  }
  if (kind === 'shelves') next.shelves = { ...DEFAULT_SHELVES };
  const replaced = replaceLeaf(grid, found, next);
  return wasPanel && found.track.size !== null
    ? setGridTrackSize(replaced, found.track.id, null)
    : replaced;
}

/** Region picks; null restores the default. */
export function setGridRegionFields(grid, leafId, patch) {
  const found = cellLeaf(grid, leafId);
  if (!found || !ASSEMBLY_REGION_KINDS.includes(found.cell.node.kind)) return grid;
  const next = { ...found.cell.node };
  for (const [key, values] of [['finished', REGION_FINISHED], ['builtBy', REGION_BUILT_BY]]) {
    if (!Object.hasOwn(patch, key)) continue;
    if (patch[key] === null) delete next[key];
    else if (values.includes(patch[key])) next[key] = patch[key];
    else return grid;
  }
  if (Object.hasOwn(patch, 'shape')) {
    const { shape } = patch;
    if (shape === null) delete next.shape;
    else if (next.kind !== 'void' && shape && typeof shape === 'object' && !Array.isArray(shape)
      && REGION_SHAPES.includes(shape.type)
      && Object.keys(shape).every((key) => ['type', 'topDepth'].includes(key))
      && (shape.topDepth === undefined || (Number.isFinite(shape.topDepth) && shape.topDepth > 0))) {
      next.shape = { ...shape };
    } else return grid;
  }
  return replaceLeaf(grid, found, next);
}

/** Sets a cell's depth (null = the run's) and align ('back', or 'face'/null = default). */
export function setGridCellDepth(grid, leafId, patch) {
  const found = cellLeaf(grid, leafId);
  if (!found || found.cell.node.kind === 'void' || !patch) return grid;
  const next = { ...found.cell.node };
  if (Object.hasOwn(patch, 'depth')) {
    const { depth } = patch;
    if (depth === null) delete next.depth;
    else if (typeof depth === 'number' && Number.isFinite(depth) && depth > 0) next.depth = depth;
    else return grid;
  }
  if (Object.hasOwn(patch, 'align')) {
    if (patch.align === 'back') next.align = 'back';
    else if (patch.align === 'face' || patch.align === null) delete next.align;
    else return grid;
  }
  const leaf = found.cell.node;
  if (Object.is(next.depth, leaf.depth) && next.align === leaf.align) return grid;
  return replaceLeaf(grid, found, next);
}

/** Set shelf picks; null clears count, bottom or top back to Auto/Equal. */
export function setGridShelves(grid, leafId, patch) {
  const found = cellLeaf(grid, leafId);
  if (!found || found.cell.node.kind !== 'shelves' || !patch) return grid;
  const leaf = found.cell.node;
  const shelves = { ...DEFAULT_SHELVES, ...leaf.shelves };
  if (Object.hasOwn(patch, 'count')) {
    if (patch.count === null) delete shelves.count;
    else if (Number.isFinite(patch.count)) {
      shelves.count = Math.min(MAX_SHELVES, Math.max(1, Math.round(patch.count)));
    } else return grid;
  }
  for (const key of ['bottom', 'top']) {
    if (!Object.hasOwn(patch, key)) continue;
    if (patch[key] === null) delete shelves[key];
    else if (Number.isFinite(patch[key]) && patch[key] >= 0) shelves[key] = patch[key];
    else return grid;
  }
  if (Object.hasOwn(patch, 'back')) {
    if (typeof patch.back !== 'boolean') return grid;
    shelves.back = patch.back;
  }
  if (['count', 'back', 'bottom', 'top'].every((key) => shelves[key] === leaf.shelves?.[key])) return grid;
  return replaceLeaf(grid, found, { ...leaf, shelves });
}

function wrapGrid(axis, makeId, nodes, sizes) {
  const id = makeId();
  const cross = autoTrack(makeId());
  const tracks = sizes.map((size) => (size === null
    ? autoTrack(makeId())
    : { id: makeId(), size, sizeMode: 'manual' }));
  const leaves = nodes.map((node) => node ?? { id: makeId(), kind: 'panel' });
  return gridOf(id, cross, axis, tracks, leaves);
}

/**
 * Wraps a cabinet leaf in panels: left, right and top, plus bottom when asked.
 * 'sides' runs the side panels full height; 'top' runs the top (and bottom) full width.
 */
export function wrapGridCell(grid, leafId, through, thickness, makeId, bottom = false) {
  if (!WRAP_THROUGH.includes(through)) return grid;
  if (!(typeof thickness === 'number' && Number.isFinite(thickness) && thickness > 0)) return grid;
  const found = locate(grid, leafId);
  if (!found || isNestedGrid(found.cell.node) || found.cell.node.kind !== 'cabinet') return grid;
  const leaf = found.cell.node;
  const t = thickness;
  const downSizes = bottom ? [t, null, t] : [t, null];
  let node;
  if (through === 'sides') {
    const outer = wrapGrid('col', makeId, [null, 'inner', null], [t, null, t]);
    const inner = wrapGrid('row', makeId, bottom ? [null, leaf, null] : [null, leaf], downSizes);
    node = { ...outer, cells: outer.cells.map((cell) => (
      cell.node === 'inner' ? { ...cell, node: inner } : cell)) };
  } else {
    const outer = wrapGrid('row', makeId, bottom ? [null, 'inner', null] : [null, 'inner'], downSizes);
    const inner = wrapGrid('col', makeId, [null, leaf, null], [t, null, t]);
    node = { ...outer, cells: outer.cells.map((cell) => (
      cell.node === 'inner' ? { ...cell, node: inner } : cell)) };
  }
  return rehomeBlind(grid, replaceLeaf(grid, found, node));
}

/** The panel types a cell could take: 'side' in a column or row, 'top' in a stack, 'back' anywhere. */
export function panelTypes(grid, leafId) {
  const found = cellLeaf(grid, leafId);
  if (!found) return [];
  return found.axis === 'row' ? ['top', 'back'] : ['side', 'back'];
}

/** Sizes a panel cell so its type's dimension is `thickness`; same reference when nothing changes. */
export function setGridPanelType(grid, leafId, type, thickness) {
  const found = cellLeaf(grid, leafId);
  if (!found || found.cell.node.kind !== 'panel') return grid;
  if (!panelTypes(grid, leafId).includes(type)) return grid;
  if (!(typeof thickness === 'number' && Number.isFinite(thickness) && thickness > 0)) return grid;
  const leaf = found.cell.node;
  const next = { id: leaf.id, kind: 'panel' };
  if (leaf.baseUnder === true) next.baseUnder = true;
  if (leaf.styleId !== undefined) next.styleId = leaf.styleId;
  if (leaf.sizes !== undefined) next.sizes = leaf.sizes;
  if (type === 'back') {
    next.depth = thickness;
    next.align = 'back';
  }
  if (type !== 'back' && leaf.doors) next.doors = leaf.doors;
  const sameLeaf = Object.is(next.depth, leaf.depth) && next.align === leaf.align
    && next.doors === leaf.doors && next.styleId === leaf.styleId && next.sizes === leaf.sizes;
  const withLeaf = sameLeaf ? grid : replaceLeaf(grid, found, next);
  return setGridTrackSize(withLeaf, found.track.id, type === 'back' ? null : thickness);
}

/** Adds a `thickness` panel cell beside a cell: a top-level column, a flat sibling, or a nested pair. */
export function addGridPanel(grid, leafId, side, thickness, makeId) {
  if (!PANEL_SIDES.includes(side)) return grid;
  if (!(typeof thickness === 'number' && Number.isFinite(thickness) && thickness > 0)) return grid;
  const found = cellLeaf(grid, leafId);
  if (!found) return grid;
  const axis = side === 'left' || side === 'right' ? 'col' : 'row';
  const before = side === 'left' || side === 'above';
  if (found.depth === 0 && axis === 'col') {
    return insertRootColumn(grid, found.cell.col + (before ? 0 : 1),
      { id: makeId(), kind: 'panel', width: thickness });
  }
  let next;
  if (found.depth > 0 && found.axis === axis) {
    const { parent, cell } = found;
    const key = trackKey(axis);
    const at = cell[axis] + (before ? 0 : 1);
    const tracks = [...parent[key]];
    tracks.splice(at, 0, { id: makeId(), size: thickness, sizeMode: 'manual' });
    const panel = { ...cell, [axis]: at, node: { id: makeId(), kind: 'panel' } };
    const cells = shiftCells(parent.cells, axis, at, 1);
    next = replaceNestedGrid(grid, parent, { ...parent, [key]: tracks, cells: ordered([...cells, panel]) });
  } else {
    const id = makeId();
    const cross = autoTrack(makeId());
    const fixed = () => ({ id: makeId(), size: thickness, sizeMode: 'manual' });
    const tracks = before ? [fixed(), autoTrack(makeId())] : [autoTrack(makeId()), fixed()];
    const panel = { id: makeId(), kind: 'panel' };
    const nodes = before ? [panel, found.cell.node] : [found.cell.node, panel];
    next = replaceLeaf(grid, found, gridOf(id, cross, axis, tracks, nodes));
  }
  return rehomeBlind(grid, next);
}

/** Sets a panel's doors: 'cover', or 'flush'/null (the default) to clear it. */
export function setGridPanelDoors(grid, leafId, doors) {
  const found = cellLeaf(grid, leafId);
  if (!found || found.cell.node.kind !== 'panel') return grid;
  if (doors !== 'cover' && doors !== 'flush' && doors !== null) return grid;
  const leaf = found.cell.node;
  if ((doors === 'cover') === (leaf.doors === 'cover')) return grid;
  const next = { ...leaf };
  if (doors === 'cover') next.doors = 'cover';
  else delete next.doors;
  return replaceLeaf(grid, found, next);
}

/** Keeps the base under a void or panel cell; false/null clears the override. */
export function setGridCellBaseUnder(grid, leafId, baseUnder) {
  const found = cellLeaf(grid, leafId);
  if (!found || !['void', 'panel'].includes(found.cell.node.kind)) return grid;
  if (baseUnder !== true && baseUnder !== false && baseUnder !== null) return grid;
  const leaf = found.cell.node;
  if ((baseUnder === true) === (leaf.baseUnder === true)) return grid;
  const next = { ...leaf };
  if (baseUnder === true) next.baseUnder = true;
  else delete next.baseUnder;
  return replaceLeaf(grid, found, next);
}

/** Sets one direction of a panel's or filler's extension, or clears it (target null). SPEC-35.3. */
export function setGridLeafExtend(grid, leafId, direction, target) {
  const found = locate(grid, leafId);
  if (!found || isNestedGrid(found.cell.node)) return grid;
  const leaf = found.cell.node;
  if (leaf.kind !== 'panel' && leaf.kind !== 'filler') return grid;
  if (!EXTEND_DIRECTIONS.includes(direction)) return grid;
  if (target !== null && !isExtendTarget(direction, target)) return grid;
  if (target === null && !leaf.extend?.[direction]) return grid;
  const extend = { ...leaf.extend };
  if (target === null) delete extend[direction];
  else extend[direction] = { ...target };
  const next = { ...leaf };
  if (Object.keys(extend).length > 0) next.extend = extend;
  else delete next.extend;
  return replaceLeaf(grid, found, next);
}

function updateTrack(grid, trackId, update) {
  function visit(node) {
    for (const key of ['cols', 'rows']) {
      const index = node[key].findIndex((track) => track.id === trackId);
      if (index >= 0) {
        const track = update(node[key][index]);
        if (track === node[key][index]) return [node, true];
        const tracks = [...node[key]];
        tracks[index] = track;
        return [{ ...node, [key]: tracks }, true];
      }
    }
    for (let index = 0; index < node.cells.length; index += 1) {
      const cell = node.cells[index];
      if (!isNestedGrid(cell.node)) continue;
      const [child, found] = visit(cell.node);
      if (!found) continue;
      if (child === cell.node) return [node, true];
      const cells = [...node.cells];
      cells[index] = { ...cell, node: child };
      return [{ ...node, cells }, true];
    }
    return [node, false];
  }
  const [next, found] = visit(grid);
  return found ? next : grid;
}

/** Sets the gap after any root or nested track (SPEC-36), or clears it (null). */
export function setGridTrackGap(grid, trackId, gap) {
  if (gap !== null && !(typeof gap === 'number' && Number.isFinite(gap) && gap >= 0)) return grid;
  return updateTrack(grid, trackId, (track) => {
    if (gap === null) {
      if (track.gap === undefined) return track;
      const next = { ...track };
      delete next.gap;
      return next;
    }
    return Object.is(track.gap, gap) ? track : { ...track, gap };
  });
}
