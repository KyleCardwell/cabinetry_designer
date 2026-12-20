import { BOTTOM_PART_KINDS } from './bottoms.js';
import { CABINET_TYPE_IDS } from './constants.js';
import { omitRepeatedColumns, spanChain } from './endViewDimensions.js';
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

/** Section depths and cut heights in drawing inches; seen ends are added in the next step. */
export function sectionChains(room, section, drawing, settings) { // eslint-disable-line no-unused-vars
  const own = wallSideOf(section);
  const other = own === 'front' ? 'back' : 'front';
  const faces = [drawing.faces[own], drawing.faces[other]];
  const side = (face) => (section.look === 'right') === (face === own) ? 'right' : 'left';
  const empty = { inner: [], middle: [], outer: [] };
  if (!faces.some(({ cut }) => cut.length)) {
    return { below: [[], []], above: [[], []], heights: { side: side(own), columns: empty } };
  }
  const below = depthRows(faces, lower);
  const upper = depthRows(faces, (run) => run.cabinetTypeId === CABINET_TYPE_IDS.UPPER);
  const cutIds = new Set(faces.flatMap(({ cut }) => cut.map(({ run }) => run.id)));
  const counters = drawing.parts.filter(({ kind, runId }) => kind === 'countertop' && cutIds.has(runId));
  for (const counter of counters) {
    const span = spanChain([counter], 'countertop')[0];
    const body = faces.flatMap(({ cut }) => cut).find(({ run }) => run.id === counter.runId);
    const depth = spanChain(body.parts.filter(({ kind }) => kind === 'profile'), 'depth')[0];
    if (!depth || Math.abs(counter.width - depth.end + depth.start) > EPSILON) below[1].push(span);
  }
  const hasLower = below.some((row) => row.length);
  const primary = faces[0].cut.length ? own : other;
  const secondary = primary === own ? other : own;
  const heights = { side: side(primary), columns: cutHeights(drawing.faces[primary], drawing) };
  let otherHeights;
  if (drawing.faces[secondary].cut.length) {
    const columns = cutHeights(drawing.faces[secondary], drawing);
    const material = heights.columns.inner.filter(({ kind }) => !SPACES.has(kind));
    if (columns.inner.some((segment) => !SPACES.has(segment.kind)
      && !material.some((own) => sameSpan(own, segment)))) {
      columns.outer = [];
      omitRepeatedColumns(columns);
      otherHeights = { side: side(secondary), columns };
    }
  }
  const sort = (rows) => rows.map((row) => row.sort((a, b) => a.start - b.start));
  return {
    below: sort(hasLower ? below : upper), above: sort(hasLower ? upper : [[], []]), heights,
    ...(otherHeights ? { otherHeights } : {}),
  };
}
