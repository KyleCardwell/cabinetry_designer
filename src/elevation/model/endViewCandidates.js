import { CABINET_TYPE_IDS } from './constants.js';
import { cornerAt } from './corners.js';
import { legPanelDetail, runEndPanelDetail, wallEndPanelDetail } from './doorDetails.js';
import { panelLevels, resolveDoorStyle } from './doorStyleResolve.js';
import { endViewKey } from './endPieceParts.js';
import { faceFeatures } from './endViewExtras.js';
import { endRunLegs } from './endViewShapes.js';
import { wallFrame } from './geometry.js';
import { landingsOn } from './landings.js';
import { endPanelSheet } from './panelThickness.js';
import { recessGeometry, recessesOn } from './recesses.js';
import { resolveWall } from './room.js';
import { endColumnSection } from './returnColumn.js';
import { runEndView } from './runSide.js';
import { runScene } from './runScene.js';
import { wallLabel } from './topology.js';
import { wallEndPanels, wallEndpointSide } from './wallEndPanels.js';
import { wallSideOf, wallSideView, wallViewForRun } from './wallSides.js';

/** An end panel's open run along the wall, from its outer face, for Auto to give it a view (EV2). */
export const END_VIEW_CLEAR = 6;

const EPSILON = 1e-6;
const FACES = ['front', 'back'];
const TYPE_NAMES = { [CABINET_TYPE_IDS.BASE]: 'base', [CABINET_TYPE_IDS.UPPER]: 'upper', [CABINET_TYPE_IDS.TALL]: 'tall' };

/** Whether a run end panel's style is sheet (it has no stiles and rails to draw). */
function runPanelIsSheet(room, view, run, side, settings) {
  const { style } = resolveDoorStyle(room, settings, 'panel',
    panelLevels(room, wallViewForRun(view, run), run, run.ends[side], { sheet: endPanelSheet(room, view, run, side, settings) }));
  return style.id === 'sheet';
}

/**
 * Along-wall clear space beyond a run end panel's outer face to the nearest run overlapping it in height, inside
 * corner, or wall landing on that face (Infinity when open all the way).
 */
function clearBeyond(room, view, run, side, settings) {
  const drawn = runScene(room, view, run, settings).drawnPieces
    .find(({ id, kind }) => id === `${run.id}:${side}` && kind === 'end_panel');
  const { atEnd } = endRunLegs(room, view, run, side, settings);
  const bounds = [drawn ?? run, ...atEnd.map(({ bounds }) => bounds)];
  const edge = side === 'left' ? Math.min(...bounds.map(({ x }) => x))
    : Math.max(...bounds.map(({ x, width }) => x + width));
  const z = Math.min(...bounds.map(({ z }) => z));
  const top = Math.max(...bounds.map(({ z, height }) => z + height));
  const gaps = [];
  // The side of the run's own recess, and of a projection overlapping the panel in height (EV3.1).
  const sides = [];
  const recess = run.recessId ? recessesOn(view).find(({ id, kind }) => id === run.recessId && kind !== 'projection') : null;
  if (recess) {
    const { x, width } = recessGeometry(recess, view.length, view.height);
    sides.push(side === 'left' ? x : x + width);
  }
  for (const feature of faceFeatures(view)) {
    if (feature.kind === 'projection' && feature.id !== run.recessId
      && feature.z < top - EPSILON && z < feature.z + feature.height - EPSILON) {
      sides.push(side === 'left' ? feature.s1 : feature.s0);
    }
  }
  for (const at of sides) {
    const gap = side === 'left' ? edge - at : at - edge;
    if (gap >= -EPSILON) gaps.push(gap);
  }
  for (const other of view.runs) {
    if (other === run || !(other.z < top - EPSILON && z < other.z + other.height - EPSILON)) continue;
    if (side === 'left' && other.x + other.width <= edge + EPSILON) gaps.push(edge - (other.x + other.width));
    if (side === 'right' && other.x >= edge - EPSILON) gaps.push(other.x - edge);
  }
  if (cornerAt(room, view, side).type === 'inside') gaps.push(side === 'left' ? edge : view.length - edge);
  for (const { a, b } of landingsOn(room, view)) {
    if (side === 'left' && b <= edge + EPSILON) gaps.push(edge - b);
    if (side === 'right' && a >= edge - EPSILON) gaps.push(a - edge);
  }
  return Math.min(Infinity, ...gaps);
}

function labelled(room, entries) {
  const counts = new Map();
  for (const { label } of entries) counts.set(label, (counts.get(label) ?? 0) + 1);
  const typed = entries.map(({ label, ...entry }) => ({
    ...entry,
    label: counts.get(label) > 1 && entry.run
      ? `${label}, ${TYPE_NAMES[entry.run.cabinetTypeId] ?? `type ${entry.run.cabinetTypeId}`}` : label,
  }));
  // Labels that still match get a number in list order (EV3.1).
  const again = new Map();
  for (const { label } of typed) again.set(label, (again.get(label) ?? 0) + 1);
  const seen = new Map();
  return typed.map((entry) => {
    if (again.get(entry.label) <= 1) return entry;
    const number = (seen.get(entry.label) ?? 0) + 1;
    seen.set(entry.label, number);
    return { ...entry, label: `${entry.label} ${number}` };
  });
}

/**
 * Every end that could have a view, in order (EV2): per wall in `wallOrder`, free wall ends, then front run ends,
 * then back run ends. Each is { key, end, label, hasLegs, auto: null | 'sheet' | 'closed' | 'plain' }, where `auto` is why
 * Auto wouldn't show it (null when it wants it).
 */
export function endCandidates(room, settings) {
  const known = new Set(room.walls.map(({ id }) => id));
  const order = [...(room.wallOrder ?? []), ...room.walls.map(({ id }) => id)]
    .filter((id, index, ids) => known.has(id) && ids.indexOf(id) === index);
  const entries = [];
  for (const wallId of order) {
    const source = room.walls.find(({ id }) => id === wallId);
    const number = wallLabel(room, source).split(' · ')[0];
    const views = new Map(FACES.map((face) => [face, resolveWall(room, source, face)]));
    const anchoredAt = (endpoint, face) => {
      const side = wallEndpointSide(room, source, endpoint, face);
      return views.get(face).runs.filter((run) => run.height > 0 && run.anchors?.[side] === true)
        .map((run) => ({ run, side }));
    };
    const freeEndpoints = ['start', 'end'].filter((endpoint) => !source.connections?.[endpoint]
      && !source.landings?.[endpoint] && FACES.some((face) => anchoredAt(endpoint, face).length > 0));

    for (const endpoint of freeEndpoints) {
      const anchored = FACES.flatMap((face) => anchoredAt(endpoint, face)
        .map((entry) => ({ ...entry, view: views.get(face) })));
      const hasLegs = anchored.some(({ run, side, view }) => endRunLegs(room, view, run, side, settings).atEnd.length > 0);
      const wants = wallEndPanels(room, source, settings).some((panel) => panel.endpoint === endpoint)
        || hasLegs
        || FACES.every((face) => anchoredAt(endpoint, face).length > 0)
        || anchored.some(({ run, side, view }) => run.ends?.[side]?.type === 'end_panel'
          && !runPanelIsSheet(room, view, run, side, settings));
      const end = { kind: 'wall', wallId, endpoint };
      entries.push({ key: endViewKey(end), end, hasLegs, label: `${number} ${endpoint}`, auto: wants ? null : 'plain' });
    }

    for (const face of FACES) {
      const view = views.get(face);
      const frame = wallFrame(room, wallSideView(source, face));
      const free = (side) => {
        const endpoint = side === 'left' ? frame.leftEndpoint : frame.rightEndpoint;
        return !source.connections?.[endpoint] && !source.landings?.[endpoint];
      };
      const ends = view.runs.flatMap((run) => ['left', 'right']
        .map((side) => ({ run, side, hasLegs: endRunLegs(room, view, run, side, settings).atEnd.length > 0 }))
        .filter(({ side, hasLegs }) => (run.ends?.[side]?.type === 'end_panel' || hasLegs)
          && !(run.anchors?.[side] === true && free(side))));
      const lefts = ends.filter(({ side }) => side === 'left').sort((a, b) => a.run.x - b.run.x);
      const rights = ends.filter(({ side }) => side === 'right')
        .sort((a, b) => b.run.x + b.run.width - (a.run.x + a.run.width));
      for (const { run, side, hasLegs } of [...lefts, ...rights]) {
        const end = { kind: 'run', wallId, runId: run.id, side };
        const auto = !hasLegs && runPanelIsSheet(room, view, run, side, settings) ? 'sheet'
          : clearBeyond(room, view, run, side, settings) < END_VIEW_CLEAR - EPSILON ? 'closed' : null;
        entries.push({ key: endViewKey(end), end, run, hasLegs, label: `${number} ${side} end`, auto });
      }
    }
  }
  return labelled(room, entries);
}

const round = (value) => Math.round(value * 64) / 64;

/** A detail's openings as depth-ordered rectangles; `flip` mirrors them across a panel `width` wide. */
function detailSig(detail, flip) {
  if (!detail) return null;
  return detail.openings.map(({ x, z, width, height }) =>
    [round(flip ? detail.width - x - width : x), round(z), round(width), round(height)])
    .sort((a, b) => a[0] - b[0] || a[1] - b[1]);
}

/** One run's end pieces seen from `side`, by depth from its own face (so a left end matches a right end). */
function runSig(room, view, run, side, settings, { countertop = true } = {}) {
  const column = endColumnSection(room, view, run, side, settings);
  const detail = runEndPanelDetail(room, view, run, side, settings);
  const { atEnd, fills } = endRunLegs(room, view, run, side, settings);
  const legPieces = atEnd.map(({ leg, bounds, back, front }) => JSON.stringify({
    piece: 'leg', edge: leg.yFrom, shape: leg.square ? 'square-leg' : leg.shapeId,
    z: round(bounds.z), height: round(bounds.height), width: round(bounds.width), back: round(back), front: round(front),
  }));
  const fillPieces = fills.filter(({ leg }) => leg.from === side).map((fill) => JSON.stringify({
    piece: fill.type, z: round(fill.bounds.z), height: round(fill.bounds.height), width: round(fill.bounds.width),
    back: round(fill.back), front: round(fill.front),
    face: fill.face ? [round(fill.face.back), round(fill.face.front)] : null,
    ret: fill.ret ? [round(fill.ret.back), round(fill.ret.front), round(fill.ret.end - fill.ret.start)] : null,
    detail: fill.type === 'panel' ? detailSig(legPanelDetail(room, view, run, fill, settings), side === 'right') : null,
  }));
  return [...legPieces, ...fillPieces, ...runEndView(room, view, run, side, settings, { returnEnd: true, column })
    .filter((piece) => !piece.wallEndpoint && (countertop || piece.piece !== 'countertop'))
    .map((piece) => JSON.stringify({
      piece: `${piece.piece}${piece.idSuffix ?? ''}`, z: round(piece.z), height: round(piece.height),
      back: round(piece.back), front: round(piece.front), behind: Boolean(piece.behind),
      outline: piece.outline?.map((point) => point.map(round)) ?? null,
      detail: piece.piece === 'end_panel' ? detailSig(detail, side === 'right') : null,
    }))].sort();
}

/**
 * What a run end looks like, for matching (EV3.1): `tall` when the run is a tall or its end panel is at least 60"
 * high and starts 12" or less off the floor, else the run's own type; the panel's door style; and how many openings
 * its detail has. Legs add their front/back edge and shape, and whether there is a panel (EV4). Without a panel,
 * style and openings don't count. Heights, depths, leg sizes/offsets, tops, bases and where the run sits don't count.
 */
function runLook(room, view, run, side, settings) {
  const { atEnd, fills } = endRunLegs(room, view, run, side, settings);
  const fill = fills.find(({ type, leg }) => type === 'panel' && leg.from === side);
  const panel = runScene(room, view, run, settings).drawnPieces
    .find(({ id, kind }) => id === `${run.id}:${side}` && kind === 'end_panel') ?? fill?.bounds;
  const tall = run.cabinetTypeId === CABINET_TYPE_IDS.TALL
    || Boolean(panel && panel.height >= 60 - EPSILON && panel.z <= 12 + EPSILON);
  const { style } = resolveDoorStyle(room, settings, 'panel',
    panelLevels(room, wallViewForRun(view, run), run, run.ends[side],
      { sheet: !fill && endPanelSheet(room, view, run, side, settings) }));
  const detail = fill ? legPanelDetail(room, view, run, fill, settings) : runEndPanelDetail(room, view, run, side, settings);
  const legs = atEnd.map(({ leg }) => JSON.stringify({ edge: leg.yFrom,
    shape: leg.square ? 'square-leg' : leg.shapeId })).sort();
  return JSON.stringify({ type: tall ? CABINET_TYPE_IDS.TALL : run.cabinetTypeId,
    panel: Boolean(panel), style: panel ? style.id : null, openings: panel ? detail?.openings.length ?? 0 : null, legs });
}

/**
 * What a candidate end is made of, for matching: a run end's look (EV3.1), and for a free wall end its run end
 * pieces by depth, left out countertops, and the wall end panel (EV2), with the two faces swapped as a second form. `{ forms: [string, ...] }`; two ends match when any form
 * of one equals the first form of the other.
 */
export function endSignature(room, candidate, settings) {
  const { end } = candidate;
  const source = room.walls.find(({ id }) => id === end.wallId);
  if (end.kind === 'run') {
    const view = resolveWall(room, source, wallSideOf(candidate.run));
    return [runLook(room, view, candidate.run, end.side, settings)];
  }
  const faces = Object.fromEntries(FACES.map((face) => {
    const view = resolveWall(room, source, face);
    const side = wallEndpointSide(room, source, end.endpoint, face);
    return [face, view.runs.filter((run) => run.height > 0 && run.anchors?.[side] === true)
      .flatMap((run) => runSig(room, view, run, side, settings, { countertop: false })).sort()];
  }));
  const panel = wallEndPanels(room, source, settings).find(({ endpoint }) => endpoint === end.endpoint);
  const form = (swap) => {
    const [front, back] = swap ? [faces.back, faces.front] : [faces.front, faces.back];
    let sig = null;
    if (panel) {
      const width = panel.front.depth + panel.thickness + panel.back.depth;
      const detail = wallEndPanelDetail(room, source, end.endpoint,
        { width, z: panel.bottom, height: panel.top - panel.bottom }, settings);
      sig = { width: round(width), bottom: round(panel.bottom), top: round(panel.top),
        front: round(swap ? panel.back.depth : panel.front.depth), back: round(swap ? panel.front.depth : panel.back.depth),
        detail: detailSig(detail, swap) };
    }
    return JSON.stringify({ front, back, panel: sig });
  };
  return [form(false), form(true)];
}
