import { BOTTOM_PART_KINDS } from './bottoms.js';
import { CABINET_TYPE_IDS } from './constants.js';
import { faceEndChains, omitRepeatedColumns, spanChain } from './endViewDimensions.js';
import { wallSideOf } from './wallSides.js';

const EPSILON = 1e-6;
const SPACES = new Set(['open', 'clearance', 'step']);
const lower = (run) => run.cabinetTypeId === CABINET_TYPE_IDS.BASE
  || run.cabinetTypeId === CABINET_TYPE_IDS.TALL;
const sameSpan = (a, b) => Math.abs(a.start - b.start) <= EPSILON && Math.abs(a.end - b.end) <= EPSILON;
const heightSpan = (pieces) => pieces.length ? {
  start: Math.min(...pieces.map(({ z }) => z)),
  end: Math.max(...pieces.map(({ z, height }) => z + height)),
} : null;

/** Material intervals at this column, including a frame but excluding overlay doors. */
function cutIntervals({ run, pieces }) {
  const box = heightSpan(pieces.filter(({ piece }) => piece === 'box' || run._frame && piece === 'faces'));
  const intervals = [];
  const add = (kind, start, end) => {
    if (end - start > EPSILON) intervals.push({ kind, start, end });
  };
  if (box) {
    const base = heightSpan(pieces.filter(({ piece }) => ['toe_kick', 'furniture_base'].includes(piece)));
    if (base) add('toe-kick', 0, Math.min(box.start, base.end));
    for (const part of pieces.filter(({ piece }) => BOTTOM_PART_KINDS.includes(piece))) {
      add('bottom', part.z, Math.min(part.z + part.height, box.start));
    }
    add('box', box.start, box.end);
    const molding = heightSpan(pieces.filter(({ piece }) => ['top_mold', 'crown'].includes(piece)));
    if (molding) add('molding', box.end, molding.end);
  }
  for (const part of pieces.filter(({ piece }) => piece === 'countertop')) {
    add('countertop', part.z, part.z + part.height);
  }
  return intervals.map((interval) => ({ ...interval, run }));
}

/** Follow the actual cut from the floor, measuring every gap exactly once. */
function cutHeights(face, drawing) {
  const intervals = face.cut.flatMap(cutIntervals).sort((a, b) => a.start - b.start || a.end - b.end);
  const inner = [];
  let cursor = 0;
  let baseCounter = false;
  const append = (end, kind) => {
    if (end - cursor <= EPSILON) return;
    inner.push({ kind, start: cursor, end });
    cursor = end;
  };
  for (const { kind, start, end, run } of intervals) {
    const gap = lower(run) && (kind === 'box' || kind === 'countertop') && inner.length
      ? 'step' : baseCounter ? 'clearance' : 'open';
    append(start, gap);
    append(end, kind);
    if (kind === 'countertop' && run.cabinetTypeId === CABINET_TYPE_IDS.BASE) baseCounter = true;
  }
  if (drawing.sides.top) {
    const soffit = face.features.filter(({ kind, cut, z }) => kind === 'soffit' && cut && z >= cursor - EPSILON)
      .sort((a, b) => a.z - b.z)[0];
    if (soffit) append(soffit.z, 'open');
    append(drawing.height, soffit ? 'soffit' : 'open');
  }
  const counter = intervals.find(({ kind, run }) => kind === 'countertop'
    && run.cabinetTypeId === CABINET_TYPE_IDS.BASE);
  const columns = {
    inner,
    middle: counter ? [{ kind: 'counter-height', start: 0, end: counter.end }] : [],
    outer: drawing.sides.top ? [{ kind: 'wall', start: 0, end: drawing.height }] : [],
  };
  omitRepeatedColumns(columns);
  return columns;
}

/** Each face supplies its lowest depth first, with a second depth for a differing stacked run. */
function depthRows(entries, predicate) {
  const rows = [[], []];
  for (const face of entries) {
    const depths = face.cut.filter(({ run }) => predicate(run)).sort((a, b) => a.run.z - b.run.z)
      .map(({ parts }) => spanChain(parts.filter(({ kind }) => kind === 'profile'), 'depth'))
      .filter((chain) => chain.length);
    const distinct = depths.filter((chain, i) => !depths.slice(0, i).some(([other]) => sameSpan(chain[0], other)));
    distinct.slice(0, 2).forEach((chain, i) => rows[i].push(...chain));
  }
  return rows;
}

/** Measure cut columns and openings locally, or use the shared end-view rules for seen ends. */
function faceChains(room, face, edge, drawing, settings) {
  const cut = [...face.cut, ...face.seen.filter(({ how }) => how === 'opening')];
  if (cut.length || !face.seen.length) {
    const atCut = { ...face, cut };
    return {
      below: depthRows([atCut], lower),
      above: depthRows([atCut], (run) => run.cabinetTypeId === CABINET_TYPE_IDS.UPPER),
      columns: cutHeights(atCut, drawing), entries: cut,
      depths: new Map(cut.map(({ run, parts }) => [run.id,
        spanChain(parts.filter(({ kind }) => kind === 'profile'), 'depth')[0]])),
    };
  }
  const { lowerRun, upperRun, lower: depth, upper, columns } = faceEndChains(
    room, face.view, edge, face.seen.map(({ run }) => run), drawing, settings,
    { ceiling: drawing.sides.top },
  );
  const ids = new Set([lowerRun?.id, upperRun?.id]);
  return {
    below: [depth, []], above: [upper, []], columns,
    entries: face.seen.filter(({ run }) => ids.has(run.id)),
    depths: new Map([[lowerRun?.id, depth[0]], [upperRun?.id, upper[0]]]),
  };
}

/** Section depths and heights in drawing inches, measured independently on each face. */
export function sectionChains(room, section, drawing, settings) {
  const own = wallSideOf(section);
  const other = own === 'front' ? 'back' : 'front';
  const side = (face) => (section.look === 'right') === (face === own) ? 'right' : 'left';
  const faces = [own, other].map((face) => faceChains(room, drawing.faces[face],
    side(face) === 'right' ? 'left' : 'right', drawing, settings));
  const combine = (name) => [0, 1].map((i) => faces.flatMap((face) => face[name][i])
    .filter((span, index, spans) => !spans.slice(0, index).some((other) => sameSpan(span, other))));
  const below = combine('below');
  const upper = combine('above');
  const drawnIds = new Set(faces.flatMap(({ entries }) => entries.map(({ run }) => run.id)));
  const counters = drawing.parts.filter(({ kind, runId }) => kind === 'countertop' && drawnIds.has(runId));
  for (const counter of counters) {
    const span = spanChain([counter], 'countertop')[0];
    const depth = faces.find(({ depths }) => depths.has(counter.runId)).depths.get(counter.runId);
    if (!depth || Math.abs(counter.width - depth.end + depth.start) > EPSILON) below[1].push(span);
  }
  const hasLower = below.some((row) => row.length);
  const primary = faces[0].entries.length || !faces[1].entries.length ? 0 : 1;
  const secondary = 1 - primary;
  const names = [own, other];
  const heights = { side: side(names[primary]), columns: faces[primary].columns };
  let otherHeights;
  if (faces[secondary].entries.length) {
    const columns = faces[secondary].columns;
    const material = heights.columns.inner.filter(({ kind }) => !SPACES.has(kind));
    if (columns.inner.some((segment) => !SPACES.has(segment.kind)
      && !material.some((own) => sameSpan(own, segment)))) {
      columns.outer = [];
      omitRepeatedColumns(columns);
      otherHeights = { side: side(names[secondary]), columns };
    }
  }
  const sort = (rows) => rows.map((row) => row.sort((a, b) => a.start - b.start));
  return {
    below: sort(hasLower ? below : upper), above: sort(hasLower ? upper : [[], []]), heights,
    ...(otherHeights ? { otherHeights } : {}),
  };
}
