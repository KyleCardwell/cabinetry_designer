import { CABINET_TYPE_IDS } from './constants.js';
import { cornerAt } from './corners.js';
import { runEndPanelDetail, wallEndPanelDetail } from './doorDetails.js';
import { panelLevels, resolveDoorStyle } from './doorStyleResolve.js';
import { endViewKey } from './endPieceParts.js';
import { wallFrame } from './geometry.js';
import { landingsOn } from './landings.js';
import { endPanelSheet } from './panelThickness.js';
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
  const edge = side === 'left' ? (drawn?.x ?? run.x) : drawn ? drawn.x + drawn.width : run.x + run.width;
  const z = drawn?.z ?? run.z;
  const top = z + (drawn?.height ?? run.height);
  const gaps = [];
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
  return entries.map(({ label, ...entry }) => ({
    ...entry,
    label: counts.get(label) > 1 && entry.run
      ? `${label}, ${TYPE_NAMES[entry.run.cabinetTypeId] ?? `type ${entry.run.cabinetTypeId}`}` : label,
  }));
}

/**
 * Every end that could have a view, in order (EV2): per wall in `wallOrder`, free wall ends, then front run ends,
 * then back run ends. Each is { key, end, label, auto: null | 'sheet' | 'closed' | 'plain' }, where `auto` is why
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
      const wants = wallEndPanels(room, source, settings).some((panel) => panel.endpoint === endpoint)
        || Boolean(source.endLegs?.[endpoint])
        || FACES.every((face) => anchoredAt(endpoint, face).length > 0)
        || anchored.some(({ run, side, view }) => run.ends?.[side]?.type === 'end_panel'
          && !runPanelIsSheet(room, view, run, side, settings));
      const end = { kind: 'wall', wallId, endpoint };
      entries.push({ key: endViewKey(end), end, label: `${number} ${endpoint}`, auto: wants ? null : 'plain' });
    }

    for (const face of FACES) {
      const view = views.get(face);
      const frame = wallFrame(room, wallSideView(source, face));
      const free = (side) => {
        const endpoint = side === 'left' ? frame.leftEndpoint : frame.rightEndpoint;
        return !source.connections?.[endpoint] && !source.landings?.[endpoint];
      };
      const ends = view.runs.flatMap((run) => ['left', 'right']
        .filter((side) => run.ends?.[side]?.type === 'end_panel' && !(run.anchors?.[side] === true && free(side)))
        .map((side) => ({ run, side })));
      const lefts = ends.filter(({ side }) => side === 'left').sort((a, b) => a.run.x - b.run.x);
      const rights = ends.filter(({ side }) => side === 'right')
        .sort((a, b) => b.run.x + b.run.width - (a.run.x + a.run.width));
      for (const { run, side } of [...lefts, ...rights]) {
        const end = { kind: 'run', wallId, runId: run.id, side };
        const auto = runPanelIsSheet(room, view, run, side, settings) ? 'sheet'
          : clearBeyond(room, view, run, side, settings) < END_VIEW_CLEAR - EPSILON ? 'closed' : null;
        entries.push({ key: endViewKey(end), end, run, label: `${number} ${side} end`, auto });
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
function runSig(room, view, run, side, settings) {
  const column = endColumnSection(room, view, run, side, settings);
  const detail = runEndPanelDetail(room, view, run, side, settings);
  return runEndView(room, view, run, side, settings, { returnEnd: true, column })
    .filter((piece) => !piece.wallEndpoint)
    .map((piece) => JSON.stringify({
      piece: `${piece.piece}${piece.idSuffix ?? ''}`, z: round(piece.z), height: round(piece.height),
      back: round(piece.back), front: round(piece.front), behind: Boolean(piece.behind),
      outline: piece.outline?.map((point) => point.map(round)) ?? null,
      detail: piece.piece === 'end_panel' ? detailSig(detail, side === 'right') : null,
    })).sort();
}

/**
 * What a candidate end is made of, for matching (EV2): its run end pieces by depth, and for a free wall end the wall
 * end panel, with the two faces swapped as a second form. `{ forms: [string, ...] }`; two ends match when any form
 * of one equals the first form of the other.
 */
export function endSignature(room, candidate, settings) {
  const { end } = candidate;
  const source = room.walls.find(({ id }) => id === end.wallId);
  if (end.kind === 'run') {
    const view = resolveWall(room, source, wallSideOf(candidate.run));
    return [JSON.stringify(runSig(room, view, candidate.run, end.side, settings))];
  }
  const faces = Object.fromEntries(FACES.map((face) => {
    const view = resolveWall(room, source, face);
    const side = wallEndpointSide(room, source, end.endpoint, face);
    return [face, view.runs.filter((run) => run.height > 0 && run.anchors?.[side] === true)
      .flatMap((run) => runSig(room, view, run, side, settings)).sort()];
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
