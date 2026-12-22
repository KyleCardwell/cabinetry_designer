import { bandRoom } from './assemblyBands.js';
import { bandPaths } from './bandPaths.js';
import { attachStrips } from './bandStrips.js';
import { memberCaps, viewRun } from './bandSweep.js';
import { bottomPartSpan, resolveLightRail, runBottomParts } from './bottoms.js';
import { bandDepths, hasToeKick } from './bandDepths.js';
import { cornerAt, frontDepth, runBackOffset } from './corners.js';
import { endLegList } from './endLegs.js';
import { floorOpenings } from './floorOpenings.js';
import { furnitureBaseBand, furnitureBasePast, runBase, runBaseProfile } from './furnitureBase.js';
import { wallFrame } from './geometry.js';
import { landingProjection } from './landings.js';
import { legRoom } from './legRoom.js';
import { resolveWall } from './room.js';
import { runScene } from './runScene.js';
import { moldingPast, moldingProfiles } from './moldingProfiles.js';
import { nosingProjection, woodTopSection } from './nosing.js';
import { resolveProfile } from './profile.js';
import { outlineBounds, sectionProfileOutline } from './sectionProfileOutline.js';
import { isCountertop, runMoldings, runTop } from './tops.js';
import { topOverhangs } from './topOverhang.js';
import { resolveTopSegments } from './topSegments.js';
import { wallEndPanelAt } from './wallSides.js';

export { bandDepths } from './bandDepths.js';
export { waterfallBand } from './waterfall.js';

const EPSILON = 1e-6;
const missingBandPaths = new WeakMap();

/** Clip a countertop outline at a vertical cut, preserving the uncut ends and their arcs. */
function clipTopOutline(outline, cut, direction) {
  const points = [];
  const append = (point) => {
    const last = points.at(-1);
    if (last && Math.hypot(last[0] - point[0], last[1] - point[1]) <= EPSILON) {
      last[2] = point[2];
    } else points.push(point);
  };
  outline.forEach(([x, z, bulge = 0], index) => {
    const [tx, tz] = outline[(index + 1) % outline.length];
    let splits = [];
    let at = (t) => [x + t * (tx - x), z + t * (tz - z)];
    const sweep = 4 * Math.atan(bulge);
    if (bulge) {
      const offset = (1 - bulge * bulge) / (4 * bulge);
      const cx = (x + tx) / 2 - (tz - z) * offset;
      const cz = (z + tz) / 2 + (tx - x) * offset;
      const radius = Math.hypot(x - cx, z - cz);
      const start = Math.atan2(z - cz, x - cx);
      at = (t) => [cx + radius * Math.cos(start + t * sweep), cz + radius * Math.sin(start + t * sweep)];
      const cosine = (cut - cx) / radius;
      if (Math.abs(cosine) <= 1) {
        const angle = Math.acos(cosine);
        const turn = 2 * Math.PI;
        splits = [angle, -angle].map((a) => (
          ((Math.sign(sweep) * (a - start)) % turn + turn) % turn / Math.abs(sweep)
        ));
      }
    } else if (tx !== x) splits = [(cut - x) / (tx - x)];
    const stops = [0, ...splits.filter((t) => t > EPSILON && t < 1 - EPSILON)
      .sort((a, b) => a - b).filter((t, i, all) => !i || t - all[i - 1] > EPSILON), 1];
    stops.slice(0, -1).forEach((a, i) => {
      const b = stops[i + 1];
      if (direction * (at((a + b) / 2)[0] - cut) < -EPSILON) return;
      const from = a === 0 ? [x, z] : [cut, at(a)[1]];
      const to = b === 1 ? [tx, tz] : [cut, at(b)[1]];
      append([...from, bulge ? (stops.length === 2 ? bulge : Math.tan((b - a) * sweep / 4)) : 0]);
      append([...to, 0]);
    });
  });
  if (points.length > 1 && Math.hypot(points[0][0] - points.at(-1)[0], points[0][1] - points.at(-1)[1]) <= EPSILON) {
    points.pop();
  }
  return points;
}

function countertopSpan(band, start, end) {
  const span = { ...band, x: start, width: end - start };
  if (band.outline) {
    span.outline = clipTopOutline(clipTopOutline(band.outline, start, 1), end, -1);
    const { minX, maxX, minY, maxY } = outlineBounds(span.outline);
    Object.assign(span, { x: minX, width: maxX - minX, z: minY, height: maxY - minY });
  }
  if (band.lines) span.lines = band.lines.flatMap((line) => {
    const { x1, x2, z1, z2 } = line;
    if (Math.max(x1, x2) < start || Math.min(x1, x2) > end) return [];
    const stops = x1 === x2 ? [0, 1] : [
      Math.max(0, Math.min((start - x1) / (x2 - x1), (end - x1) / (x2 - x1))),
      Math.min(1, Math.max((start - x1) / (x2 - x1), (end - x1) / (x2 - x1))),
    ];
    return [{ x1: Math.max(start, Math.min(end, x1)), z1: z1 + stops[0] * (z2 - z1),
      x2: Math.max(start, Math.min(end, x2)), z2: z1 + stops[1] * (z2 - z1) }];
  });
  return span;
}

/** Active top inserts and the remaining main-top spans, all in elevation coordinates. */
export function segmentedCountertop(run, scene, top, countertop) {
  const pieces = new Map(scene.result.pieces.map((piece) => [piece.id, piece]));
  const topSegments = resolveTopSegments(run, top.kind).segments.flatMap((segment) => {
    const columns = segment.columnIds.map((id) => pieces.get(id)).filter(Boolean);
    if (!columns.length) return [];
    const x = Math.min(...columns.map((column) => column.x));
    const end = Math.max(...columns.map((column) => column.x + column.width));
    return [{ id: `${run.id}:top-${segment.id}`, kind: segment.kind, x, width: end - x,
      z: run.z + run.height - segment.drop, height: segment.drop + top.height }];
  });
  if (!countertop || !topSegments.length) return { countertops: countertop ? [countertop] : [], topSegments };
  const countertops = [];
  let start = countertop.x;
  const end = countertop.x + countertop.width;
  for (const segment of [...topSegments].sort((a, b) => a.x - b.x)) {
    const cut = Math.min(segment.x, end);
    if (cut > start + EPSILON) countertops.push(countertopSpan(countertop, start, cut));
    start = Math.max(start, segment.x + segment.width);
  }
  if (end > start + EPSILON) countertops.push(countertopSpan(countertop, start, end));
  return { countertops, topSegments };
}

function countertopProfile(room, wall, run, settings) {
  const profile = resolveProfile(settings, room, wall);
  const top = runTop(wall, run, profile);
  return {
    picked: top.kind === 'wood' ? moldingProfiles(profile, settings, run).nosing : null,
    reference: run.z + run.height + top.height,
    overhangs: topOverhangs(room, wall, run, settings),
  };
}

/**
 * How far a band runs past a free end of a run (SPEC-42.1): a top by its overhang or projection; a
 * toe kick stops short (negative), 1" from an end panel's face, else 1/4" from the cabinet's side.
 */
export function bandPast(room, wall, run, side, band, settings) {
  if (band === 'furnitureBase') return furnitureBasePast(runBaseProfile(room, wall, run, settings));
  const depths = bandDepths(settings);
  if (band === 'countertop') {
    const { picked, overhangs } = countertopProfile(room, wall, run, settings);
    return overhangs[side] + nosingProjection(picked);
  }
  if (band !== 'toeKick') {
    return moldingPast(moldingProfiles(resolveProfile(settings, room, wall), settings), band, settings);
  }
  const setback = run.ends?.[side]?.type === 'end_panel'
    ? depths.toeKickEndPanelSetback
    : depths.toeKickSideSetback;
  return -Math.min(setback, run.width / 2);
}

/** Where a band ends at a free end of a run. */
export function freeEdge(room, wall, run, side, band, settings) {
  // A furniture base returns at the panel beside end legs supported independently of it.
  const legs = band === 'furnitureBase' ? endLegList(run)
    .filter((leg) => leg.end.side === side && leg.sitsOn !== 'base') : [];
  const inset = legs.length ? legRoom({ ...run, endLegs: undefined, legs }, settings)[side] : 0;
  return side === 'left'
    ? run.x + inset - bandPast(room, wall, run, side, band, settings)
    : run.x + run.width - inset + bandPast(room, wall, run, side, band, settings);
}

/** Whether a run carries this top family or floor base kind. */
export function carries(room, wall, run, band, settings) {
  if (band === 'toeKick') return runBaseProfile(room, wall, run, settings).kind === 'toe_kick';
  if (band === 'furnitureBase') return runBaseProfile(room, wall, run, settings).kind === 'furniture_base';
  const { kind } = runTop(wall, run, resolveProfile(settings, room, wall));
  if (band === 'countertop') return isCountertop(kind);
  return runMoldings(wall, run, resolveProfile(settings, room, wall), settings)[band];
}

/** Runs meeting this side: other floor bases, or runs overlapping the box in height. */
export function touching(wall, run, side, floorBase = false) {
  const edge = side === 'left' ? run.x : run.x + run.width;
  return wall.runs.filter((other) => other.id !== run.id
    && Math.abs((side === 'left' ? other.x + other.width : other.x) - edge) <= EPSILON
    && (floorBase ? hasToeKick(other)
      : Math.min(run.z + run.height, other.z + other.height) - Math.max(run.z, other.z) > EPSILON));
}

/** The blocking wall's reach toward the room, measured from this wall face. */
export function wallReach(room, wall, run, side, settings) {
  const anchor = run.anchors?.[side];
  if (anchor?.to === 'recess' && run._plane?.recessId === anchor.recessId) return 0;
  if (anchor?.to === 'wall') return landingProjection(room, wall, anchor.wallId);
  if (anchor !== true || wallEndPanelAt(room, wall, side, settings)) return null;
  const corner = cornerAt(room, wall, side);
  if (corner.type !== 'inside') return null;
  const neighbor = room.walls.find(({ id }) => id === corner.neighborWallId);
  return wallFrame(room, neighbor).length * Math.abs(Math.sin(corner.angle * Math.PI / 180));
}

/** A floor band's square end where a waterfall meets it. */
export function waterfallFloorEnd(room, view, run, side, kind, settings) {
  const edge = side === 'left' ? run.x : run.x + run.width;
  if (kind === 'toeKick' || kind === 'furnitureBase') {
    const waterfall = waterfallEnds(room, view, run, settings)[side];
    if (waterfall) {
      const overhang = topOverhangs(room, view, run, settings)[side];
      if (overhang === 0 || waterfall.baseToLeg) {
        // A touching leg retains the toe kick's end-panel setback; a bridged gap does not.
        const x = kind === 'toeKick' && overhang === 0 && run.ends?.[side]?.type === 'end_panel'
          ? freeEdge(room, view, run, side, kind, settings)
          : edge + (side === 'left' ? -1 : 1) * overhang;
        return { type: 'square', x };
      }
    }
  }
}

/**
 * A run anchored to an open wall end with no wall end panel has nothing beyond it,
 * so its bands end as at a free end, regardless of wall thickness.
 */
export function isOpenWallEnd(room, wall, run, side, settings) {
  return run.anchors?.[side] === true
    && cornerAt(room, wall, side).type === 'open' && !wallEndPanelAt(room, wall, side, settings);
}

/** Effective waterfall picks at free countertop ends; blocked picks stay stored. */
export function waterfallEnds(room, wall, run, settings) {
  const result = { left: null, right: null, warnings: [] };
  if (!run.waterfall || !isCountertop(runTop(wall, run, resolveProfile(settings, room, wall)).kind)) {
    return result;
  }
  let scene;
  for (const side of ['left', 'right']) {
    const pick = run.waterfall[side];
    if (!pick || typeof pick !== 'object' || Array.isArray(pick)) continue;
    const anchor = run.anchors?.[side];
    // Check blockers directly: resolving a return's overhang consults waterfallEnds.
    const blocked = touching(wall, run, side).length > 0
      || (anchor === true && !isOpenWallEnd(room, wall, run, side, settings))
      || anchor?.to === 'wall' || anchor?.to === 'recess'
      || (run.ends?.[side]?.type === 'blind'
        && (scene ??= runScene(room, wall, run, settings)).panelBySide[side]);
    if (blocked) result.warnings.push({ code: 'waterfall-end-blocked', runId: run.id, side });
    else result[side] = { baseToLeg: pick.baseToLeg === true };
  }
  return result;
}

/** Floor-base spans, retaining the run's outer ends and returning at each opening. */
export function runBaseSpans(run, settings, scene, kind, base, outer) {
  const segments = [];
  const depths = bandDepths(settings);
  const openingEnd = (x, side, neighbour) => {
    const facing = side === 'left' ? -1 : 1;
    const past = kind === 'furnitureBase' ? furnitureBasePast(base)
      : -(neighbour === 'panel' ? depths.toeKickEndPanelSetback : depths.toeKickSideSetback);
    return { type: 'return', x: x + facing * past, side: x, facing,
      ...(kind === 'furnitureBase' ? { base } : {}) };
  };
  let start = run.x;
  let left = outer[0];
  for (const opening of floorOpenings(run, scene.cells).filter(({ baseUnder }) => !baseUnder)) {
    const end = Math.min(opening.x, run.x + run.width);
    if (end > start + EPSILON) {
      segments.push({ start, end, ends: [left, openingEnd(end, 'right', opening.left)] });
    }
    const next = Math.min(opening.x + opening.width, run.x + run.width);
    if (next >= start) {
      start = next;
      left = openingEnd(start, 'left', opening.right);
    }
  }
  if (run.x + run.width > start + EPSILON) {
    segments.push({ start, end: run.x + run.width, ends: [left, outer[1]] });
  }
  return segments;
}

/** Draw the retained floor-base spans with today's profiles and cutouts. */
export function runBaseSegments(room, wall, run, settings, scene, kind, base) {
  const { paths } = bandPaths(room, settings);
  const path = paths.find((path) => path.kind === kind && Math.abs(path.height - base.height) <= EPSILON
    && path.segments.some((segment) => segment.wallId === wall.id && segment.face === (wall.side ?? 'front')
      && segment.runId === run.id && !segment.corner && !segment.return));
  if (!path) return [];
  const outer = memberCaps(room, path, wall, run, settings);
  return runBaseSpans(run, settings, scene, kind, base, outer).map((segment) => {
    const [left, right] = segment.ends;
    const band = kind === 'furnitureBase' ? furnitureBaseBand(base, segment.ends)
      : { x: left.x, z: 0, width: right.x - left.x, height: base.height };
    return { ...segment, band };
  }).filter(({ band }) => band.width > 0);
}

/** Chip lines on drawn end panels and fillers, independent of the swept bands. */
export function runChipLines(scene) {
  const { drawnPieces, hiddenIds, endBottom } = scene;
  return endBottom.chip > 0
    ? drawnPieces
      .filter((piece) => (piece.kind === 'filler' || piece.kind === 'end_panel')
        && !piece.extend?.down
        && !hiddenIds.has(piece.id))
      .map((piece) => ({
        pieceId: piece.id,
        x1: piece.x,
        x2: piece.x + piece.width,
        z: piece.z + endBottom.chip,
      }))
    : [];
}

/**
 * The bands around a run (SPEC-42): its toe kick, its top (countertop, or top mold and crown), the
 * parts below it, and the chip lines on its end panels and fillers, in elevation coordinates. The
 * canvas and the DXF both draw from it. `wall` is the resolved wall face; `scene` is runScene's.
 * Each drawn band comes from its path sweep.
 * `countertop` retains the overall envelope for end dimensions; drawing uses `countertops` and
 * `topSegments`, which remove the inserts' column spans from the main top.
 */
export function runBands(room, wall, run, settings, scene) {
  const bandsRoom = bandRoom(room, settings);
  const bandWall = bandsRoom === room ? null : bandsRoom.walls.find(({ id }) => id === wall.id);
  const spans = (bandWall?.runs ?? []).filter(({ _bandOf }) => _bandOf === run.id);
  let spanBands;
  const combinedMolding = (kind) => {
    if (!spanBands) {
      const view = resolveWall(bandsRoom, bandWall, wall.side ?? 'front');
      spanBands = spans.map((span) => runBands(bandsRoom, view, span, settings,
        runScene(bandsRoom, view, span, settings)));
    }
    const members = spanBands.map((bands) => bands[kind]).filter(Boolean);
    if (!members.length) return null;
    const x = Math.min(...members.map((band) => band.x));
    const end = Math.max(...members.map((band) => band.x + band.width));
    return { x, z: members[0].z, width: end - x, height: members[0].height,
      lines: members.flatMap((band) => band.lines ?? []),
      ends: [members[0].ends[0], members.at(-1).ends[1]] };
  };
  const { drawnPieces, panelBySide, endBottom } = scene;
  const runEnd = run.x + run.width;
  const panelStart = panelBySide.left ? Math.min(panelBySide.left.x, run.x) : null;
  const panelEnd = panelBySide.right ? Math.max(panelBySide.right.x + panelBySide.right.width, runEnd) : null;
  let paths;
  const sweptPieces = new Map();
  const sweptBand = (kind, z, height, profiled = false) => {
    if (spans.length && (kind === 'crown' || kind === 'topMold')) return combinedMolding(kind);
    const missing = (reason) => {
      let reported = missingBandPaths.get(room);
      if (!reported) missingBandPaths.set(room, reported = new Set());
      const key = `${run.id}|${kind}`;
      if (!reported.has(key)) {
        reported.add(key);
        console.error('band-path-missing', { runId: run.id, kind, reason });
      }
      return null;
    };
    paths ??= bandPaths(room, settings);
    const pathId = paths.ends.get(`${run.id}|${kind}|${z}|left`)?.pathId;
    const path = paths.paths.find((path) => path.id === pathId && Math.abs(path.height - height) <= EPSILON);
    if (!path) return missing('path');
    const segment = path.segments.find((segment) => segment.wallId === wall.id
      && segment.face === (wall.side ?? 'front') && segment.runId === run.id && !segment.return);
    if (!segment) return missing('segment');
    // The owner's segment ends at the turn, not the run edge, on its corner side.
    const turnAt = (side) => path?.vertices.some(({ type, corner }) => type === 'turn'
      && corner?.runId === run.id && corner.side === side);
    const view = viewRun(room, path, run.id, settings);
    if (!view) return missing('view');
    const cornerOwner = (turnAt('left') || turnAt('right')) && view.lines?.length > 0;
    // Keep each kind's public fields: plain bands have no outline, and toe kicks have no lines.
    const waterfall = kind === 'countertop'
      && [path.start, path.end].some(({ type }) => type === 'waterfall');
    const publicBand = ({ x, z, width, height, outline, lines, ends, hasCutouts, strips }) => {
      const result = { x, z, width, height,
        ...(profiled || waterfall || hasCutouts ? { outline } : {}),
        ...(profiled || waterfall || cornerOwner || ['topMold', 'crown', 'furnitureBase'].includes(kind) ? { lines } : {}),
        ...(kind === 'topMold' || kind === 'crown' ? { ends } : {}) };
      attachStrips(result, strips);
      return result;
    };
    sweptPieces.set(kind, view.pieces.map(publicBand));
    return publicBand(view);
  };
  const profile = resolveProfile(settings, room, wall);
  const moldings = moldingProfiles(profile, settings, run);
  const base = runBase(room, wall, run, settings, scene);
  const top = runTop(wall, run, profile);
  const boxTop = run.z + run.height;
  const drawn = runMoldings(wall, run, profile, settings);
  const topMold = drawn.topMold
    ? sweptBand('topMold', boxTop, profile.topMoldHeight, !!moldings.topMold)
    : null;
  const crown = drawn.crown
    ? sweptBand('crown', boxTop + profile.crownStackHeight - profile.crownHeight, profile.crownHeight, !!moldings.crown)
    : null;
  const span = bottomPartSpan(
    run,
    drawnPieces,
    { start: panelStart ?? run.x, end: panelEnd ?? runEnd },
    endBottom.chip > 0,
  );
  const bottomParts = runBottomParts(run).map((part) => {
    const picked = part.kind === 'light_rail' && resolveLightRail(profile, settings, run, part).picked;
    const outline = picked && sectionProfileOutline(picked.geometry);
    let lines;
    if (outline) {
      const { minY, maxY } = outlineBounds(outline);
      const tolerance = 1 / 64;
      const levels = outline.map(([, y]) => y)
        .filter((y) => y > minY + tolerance && y < maxY - tolerance)
        .sort((a, b) => a - b)
        .reduce((distinct, y) => {
          if (!distinct.length || y - distinct.at(-1) > tolerance) distinct.push(y);
          return distinct;
        }, []);
      lines = levels.map((y) => ({ x1: span.start, z1: part.z + part.height + y,
        x2: span.end, z2: part.z + part.height + y }));
    }
    return {
      id: part.id,
      kind: part.kind,
      doors: part.doors,
      x: span.start,
      z: part.z,
      width: span.end - span.start,
      height: part.height,
      ...(part.behind ? { behind: true } : {}),
      ...(lines ? { lines } : {}),
    };
  });
  const chipLines = runChipLines(scene);
  if (base.kind === 'toe_kick') sweptBand('toeKick', 0, base.height);
  const toeKicks = sweptPieces.get('toeKick') ?? [];
  if (base.kind === 'furniture_base') sweptBand('furnitureBase', 0, base.height, !!base.picked);
  const furnitureBases = sweptPieces.get('furnitureBase') ?? [];
  const overhangs = topOverhangs(room, wall, run, settings);
  const section = top.kind === 'wood' && woodTopSection(moldings.nosing, top.height,
    (runBackOffset(run) - overhangs.back) - (frontDepth(run, settings) + overhangs.front));
  const topZ = section ? boxTop + top.height + section.minY : boxTop;
  const countertop = isCountertop(top.kind)
    ? sweptBand('countertop', topZ, boxTop + top.height - topZ, !!section) : null;
  return { top, toeKicks, furnitureBases, countertop, topMold, crown, bottomParts, chipLines,
    ...segmentedCountertop(run, scene, top, null),
    countertops: sweptPieces.get('countertop') ?? [] };
}
