import { CABINET_TYPE_IDS } from './constants.js';
import { verticalChains } from './dimensions.js';
import { plotScale } from './drawingScale.js';
import { endViewKey } from './endPieceParts.js';
import { endRunLegs } from './endViewShapes.js';
import { DIMENSION_ROW_SPACING, labelRecords, placeLabels } from './elevationDimensions.js';
import { resolveWall } from './room.js';
import { wallEndpointSide } from './wallEndPanels.js';
import { wallSideOf } from './wallSides.js';

const EPSILON = 1e-6;
const RUN_HEIGHT_KINDS = new Set(['box', 'frame', 'frame-opening', 't-filler', 'step']);

/** The nearest eligible lower and upper on the face supplying the height chain. */
function endViewFace(room, end, drawing) {
  const wall = room.walls.find(({ id }) => id === end.wallId);
  const free = end.kind === 'wall';
  const subject = free ? null : (wall.sideSource ?? wall).runs.find(({ id }) => id === end.runId);
  let view = resolveWall(room, wall, subject ? wallSideOf(subject) : 'front');
  if (free && !view.runs.length) view = resolveWall(room, wall, 'back');
  const edge = free ? wallEndpointSide(room, wall, end.endpoint, view.side) : end.side;
  const drawn = new Set(drawing.parts.map(({ runId }) => runId));
  return { view, edge, subject, runs: view.runs.filter((run) => run.id === subject?.id || drawn.has(run.id)) };
}

/** The nearest eligible lower and upper among the runs actually seen on one face. */
function dimensionRuns(seen, edge, subject) {
  const distance = (run) => edge === 'left' ? run.x : -(run.x + run.width);
  const runs = seen.filter((run) => run.height > EPSILON)
    .sort((a, b) => distance(a) - distance(b));
  const visible = runs.filter((run) => run.id === subject?.id || !runs.some((nearer) => (
    distance(nearer) < distance(run) - EPSILON
    && Math.min(nearer.z + nearer.height, run.z + run.height) - Math.max(nearer.z, run.z) > EPSILON
  )));
  return {
    lowerRun: visible.find(({ cabinetTypeId }) => cabinetTypeId === CABINET_TYPE_IDS.BASE
      || cabinetTypeId === CABINET_TYPE_IDS.TALL) ?? null,
    upperRun: visible.find(({ cabinetTypeId }) => cabinetTypeId === CABINET_TYPE_IDS.UPPER) ?? null,
  };
}

/** Outside both legs around a fitted panel, else the panel or combined box and face depth. */
function depthChain(room, view, run, edge, end, drawing, settings) {
  if (!run) return [];
  const key = endViewKey({ kind: 'run', runId: run.id, side: edge });
  const wall = room.walls.find(({ id }) => id === view.id);
  const wallPanel = drawing.parts.find(({ kind, panelOf, z, height }) => (
    kind === 'end_panel' && (end ? end.kind === 'wall' && panelOf === drawing.key
      : panelOf?.startsWith(`wall:${wall.id}:`)
        && wallEndpointSide(room, wall, panelOf.split(':').at(-1), view.side) === edge)
    && z < run.z + run.height - EPSILON && z + height > run.z + EPSILON
  ));
  const panel = wallPanel || drawing.parts.find(({ kind, panelOf }) => kind === 'end_panel' && panelOf === key);
  const { atEnd, fills } = endRunLegs(room, view, run, edge, settings);
  if (wallPanel || fills.some(({ type, leg }) => type === 'panel' && leg.from === edge)) {
    // A wall panel can span two faces, with one leg supplied by each face.
    const endpoint = end?.endpoint ?? wallPanel?.panelOf.split(':').at(-1);
    const placements = wallPanel ? ['front', 'back'].flatMap((face) => {
      const faceView = resolveWall(room, wall, face);
      const side = wallEndpointSide(room, wall, endpoint, face);
      return faceView.runs.filter((run) => run.anchors?.[side] === true)
        .flatMap((run) => endRunLegs(room, faceView, run, side, settings).atEnd);
    }) : atEnd;
    const ids = new Set(placements.map(({ leg }) => `${drawing.key}:${leg.id}`));
    const legs = drawing.parts.filter(({ id, kind }) => kind === 'leg' && ids.has(id));
    if (legs.length >= 2) return spanChain(legs, 'depth');
  }
  const parts = panel ? [panel] : drawing.parts.filter(({ kind, runId }) => kind === 'profile' && runId === run.id);
  return spanChain(parts, 'depth');
}

export function spanChain(parts, kind) {
  if (!parts.length) return [];
  const start = Math.min(...parts.map(({ x }) => x));
  const end = Math.max(...parts.map(({ x, width }) => x + width));
  return end - start > EPSILON ? [{ kind, start, end }] : [];
}

/** Collapse each run's rails, openings, T-fillers and steps into one height. */
function runHeights(chain, runs) {
  const merged = [];
  let previousRun = null;
  for (const segment of chain) {
    const owner = RUN_HEIGHT_KINDS.has(segment.kind) ? runs.find((run) => (
      segment.end > run.z + EPSILON && segment.start < run.z + run.height - EPSILON
    )) : null;
    const previous = merged.at(-1);
    if (owner && previousRun === owner && Math.abs(previous.end - segment.start) <= EPSILON) {
      previous.end = segment.end;
    } else {
      merged.push({ ...segment, ...(owner ? { kind: 'box' } : {}) });
    }
    previousRun = owner;
  }
  return merged;
}

/** Shared run picking, depths and heights for an end seen on a single face. */
export function faceEndChains(room, view, edge, seen, drawing, settings,
  { subject = null, end = null, ceiling = true } = {}) {
  const { lowerRun, upperRun } = dimensionRuns(seen, edge, subject);
  const lower = depthChain(room, view, lowerRun, edge, end, drawing, settings);
  const upper = depthChain(room, view, upperRun, edge, end, drawing, settings);
  const counter = lowerRun ? spanChain(drawing.parts.filter(({ kind, runId }) => (
    kind === 'countertop' && runId === lowerRun.id
  )), 'countertop') : [];
  const sameDepth = lower.length && counter.length
    && Math.abs(lower[0].end - lower[0].start - counter[0].end + counter[0].start) <= EPSILON;
  const columns = verticalChains(room, view, { lowerRun, upperRun }, settings, edge);
  columns.inner = runHeights(columns.inner, [lowerRun, upperRun].filter(Boolean));
  if (!ceiling) {
    // The open space/soffit above the last cabinet belongs to a ceiling this view doesn't draw.
    while (['open', 'soffit'].includes(columns.inner.at(-1)?.kind)) columns.inner.pop();
    columns.outer = [];
  }
  omitRepeatedColumns(columns);
  return { lowerRun, upperRun, lower, upper, counter: sameDepth ? [] : counter, columns };
}

/** End-view depths and heights in the view's own inches, nearest rows/columns first (EV5). */
export function endViewChains(room, end, drawing, settings) {
  const { view, edge, subject, runs } = endViewFace(room, end, drawing);
  const { lowerRun, lower, upper, counter, columns } = faceEndChains(
    room, view, edge, runs, drawing, settings, { subject, end, ceiling: end.kind !== 'wall' },
  );
  return {
    below: lowerRun ? [lower, counter] : [upper, []],
    above: [lowerRun ? upper : []],
    heights: { side: drawing.sides.right ? 'left' : 'right', columns },
  };
}

/** Hide a single span already measured by a column farther out. */
export function omitRepeatedColumns(columns) {
  for (const column of ['inner', 'middle']) {
    const chain = columns[column];
    const outside = column === 'inner' ? [columns.middle, columns.outer] : [columns.outer];
    if (chain.length === 1 && outside.some((outside) => outside.length === 1
      && Math.abs(chain[0].start - outside[0].start) <= EPSILON
      && Math.abs(chain[0].end - outside[0].end) <= EPSILON)) columns[column] = [];
  }
}

/** Payload dimension records, using wall-elevation spacing and moved-label placement (EV5). */
export function endViewDimensions(room, end, drawing, settings) {
  return chainDimensions(endViewChains(room, end, drawing, settings), drawing, settings);
}

/** Shared placement for side views and sections, including an optional opposite-face column. */
export function chainDimensions({ below, above, heights, otherHeights }, drawing, settings) {
  const extent = { left: 0, right: drawing.length, bottom: 0, top: drawing.sides.top ? drawing.height : 0 };
  for (const { x, z, width, height } of drawing.parts) {
    extent.left = Math.min(extent.left, x);
    extent.right = Math.max(extent.right, x + width);
    extent.bottom = Math.min(extent.bottom, z);
    extent.top = Math.max(extent.top, z + height);
  }
  const scale = plotScale(settings);
  const spacing = DIMENSION_ROW_SPACING * scale;
  const dimensions = [];
  for (const [chains, where, names] of [
    [below, 'bottom', ['lower.inner', 'lower.outer']],
    [above, 'top', ['upper.inner', 'upper.outer']],
    ...[heights, otherHeights].filter(Boolean).map(({ side, columns }) => [
      ['inner', 'middle', 'outer'].map((column) => columns[column]), side,
      ['inner', 'middle', 'outer'].map((column) => `${side}.${column}`),
    ]),
  ]) {
    const vertical = where === 'left' || where === 'right';
    const outward = where === 'bottom' || where === 'left' ? -1 : 1;
    const base = extent[where];
    let at = base + outward * spacing;
    chains.forEach((chain, index) => {
      const segments = chain.filter(({ start, end }) => end - start > EPSILON);
      if (!segments.length) return;
      const { placed, levels, step } = placeLabels(segments, at, outward, scale);
      dimensions.push(...labelRecords(placed, names[index], base, at, vertical));
      at += outward * (spacing + levels * step);
    });
  }
  return dimensions;
}
