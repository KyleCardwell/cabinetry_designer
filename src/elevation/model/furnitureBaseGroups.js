import { buildCacheFor } from './buildCache.js';
import { bandPaths } from './bandPaths.js';
import { endEdgeX, frontContour } from './bandEnds.js';
import { DEFAULT_SETTINGS } from './constants.js';
import { frontDepth, runBackOffset } from './corners.js';
import { runBase } from './furnitureBase.js';
import { wallLength } from './geometry.js';
import { compareRuns } from './parts.js';
import { runBaseSegments, touching } from './runBands.js';
import { runScene } from './runScene.js';
import { edgeScribe } from './scribe.js';
import { wallNumbers } from './topology.js';
import { WALL_SIDES, wallEndPanelAt, wallSideView } from './wallSides.js';

const EPSILON = 1e-6;
const same = (a, b) => Math.abs(a - b) <= EPSILON;

function baseEntries(room, wall, run, settings, pathEnds) {
  const scene = runScene(room, wall, run, settings);
  const base = runBase(room, wall, run, settings, scene);
  if (base.kind !== 'furniture_base') return [];
  const segments = runBaseSegments(room, wall, run, settings, scene, 'furnitureBase', base);
  return segments.map(({ start, end: segmentEnd, ends, band }, index) => {
    const bandEnds = ends.map((end, index) => {
      const side = index === 0 ? 'left' : 'right';
      let x = index === 0 ? band.x : band.x + band.width;
      if (!['return', 'square'].includes(end.type) && end.outline) {
        x = endEdgeX(frontContour(end.outline, index === 0 ? 1 : -1), 0, index === 0 ? 1 : -1);
      }
      const wrapsToeKick = end.returnLength != null && touching(wall, run, side, true).some((other) => {
        const toeEnd = pathEnds.get(`${other.id}|toeKick|0|${side === 'left' ? 'right' : 'left'}`);
        return toeEnd?.type === 'die-in' && toeEnd.against?.band === 'furnitureBase'
          && toeEnd.against.id === run.id;
      });
      // A return to a toe kick includes the proud, just like a free end; wall stops do not.
      const wallReturn = end.returnLength != null && !wrapsToeKick;
      if (wallReturn) x = end.side;
      // Ordered bases cover the wall end panel as well as the return beyond it.
      const reachesEnd = index === 0 ? same(start, run.x) : same(segmentEnd, run.x + run.width);
      const panel = reachesEnd && run.anchors?.[side] === true && wallEndPanelAt(room, wall, side, settings);
      if (panel) x += (index === 0 ? -1 : 1) * panel.width;
      const squareStop = reachesEnd && (end.type === 'square' || wallReturn);
      return { x, squareStop, panelStop: squareStop && Boolean(scene.panelBySide[side]) };
    });
    const allowance = settings.scribe ?? DEFAULT_SETTINGS.scribe;
    const contact = edgeScribe(room, { ...settings, scribe: allowance }, {
      wallId: wall.id, side: wall.side, start: bandEnds[0].x, end: bandEnds[1].x,
      back: runBackOffset(run), front: frontDepth(run, settings) + base.proud,
      bottom: 0, top: base.height, visible: 'front',
    });
    bandEnds.forEach((end, index) => {
      end.scribe = end.squareStop ? end.panelStop ? allowance : contact[index === 0 ? 'left' : 'right'] : 0;
    });
    const mapX = (x) => wall.side === 'back' ? wall.length - x : x;
    const [left, right] = wall.side === 'back' ? bandEnds.toReversed() : bandEnds;
    return { run, wall, key: `furniture_base:${run.id}${index ? `:${index + 1}` : ''}`,
      // The bandParts id of this segment, so a drawn band finds its ordered group (GC1).
      bandId: `${run.id}:furniture_base${index ? `:${index + 1}` : ''}`,
      height: base.height, depth: frontDepth(run, settings) + base.proud,
      start: mapX(left.x), end: mapX(right.x), leftScribe: left.scribe, rightScribe: right.scribe,
      runStart: mapX(wall.side === 'back' ? segmentEnd : start),
      runEnd: mapX(wall.side === 'back' ? start : segmentEnd) };
  });
}

function groupSize(entries, settings) {
  const first = entries[0];
  const start = Math.min(...entries.map((entry) => entry.start));
  const end = Math.max(...entries.map((entry) => entry.end));
  const scribe = settings.scribe ?? DEFAULT_SETTINGS.scribe;
  const faces = WALL_SIDES.flatMap((side) => {
    const onFace = entries.filter((entry) => entry.wall.side === side);
    return onFace.length ? [{ wallId: first.wall.id, side, runIds: [...new Set(onFace.map(({ run }) => run.id))] }] : [];
  });
  // Constant-depth spans in front-face coordinates. Internal transitions stay at the run seam;
  // only exposed ends include the band's returns or corner cope.
  const steps = faces.flatMap(({ wallId, side }) => {
    const onFace = entries.filter((entry) => entry.wall.side === side)
      .sort((a, b) => a.runStart - b.runStart);
    const spans = [];
    onFace.forEach((entry, index) => {
      const previous = onFace[index - 1];
      const next = onFace[index + 1];
      const x1 = previous && same(previous.runEnd, entry.runStart) ? entry.runStart : entry.start;
      const x2 = next && same(entry.runEnd, next.runStart) ? entry.runEnd : entry.end;
      const last = spans.at(-1);
      if (last && same(last.x2, x1) && same(last.depth, entry.depth)) last.x2 = x2;
      else spans.push({ wallId, side, x1, x2, depth: entry.depth });
    });
    return spans;
  });
  const depths = faces.map(({ side }) => Math.max(...entries
    .filter((entry) => entry.wall.side === side).map((entry) => entry.depth)));
  return { key: first.key, runIds: [...new Set(entries.map(({ run }) => run.id))],
    bandIds: entries.map(({ bandId }) => bandId),
    height: first.height, orderedHeight: first.height + scribe, width: end - start,
    orderedWidth: end - start
      + Math.max(0, ...entries.filter((entry) => same(entry.start, start)).map((entry) => entry.leftScribe))
      + Math.max(0, ...entries.filter((entry) => same(entry.end, end)).map((entry) => entry.rightScribe)),
    depth: depths.reduce((sum, depth) => sum + depth, 0) + (faces.length === 2 ? first.wall.thickness ?? 0 : 0),
    steps, faces };
}

/** One ordered furniture base per connected group, in roomParts' wall/face/lower-run walk order.
 * faces identify member runs; steps retain constant-depth spans in the wall's front coordinates.
 * Inside corners never link groups across walls.
 */
export function furnitureBaseGroups(room, settings = DEFAULT_SETTINGS) {
  const cache = buildCacheFor(room);
  if (!cache) return buildFurnitureBaseGroups(room, settings);
  return cache.byRoom('furnitureBaseGroups', room, settings,
    () => buildFurnitureBaseGroups(room, settings));
}

function groupsFromEntries(room, settings, members, links, pathEnds) {
  const byId = new Map((room?.walls ?? []).map((wall) => [wall.id, wall]));
  const walls = [...wallNumbers(room)].sort((a, b) => a[1] - b[1]).map(([id]) => byId.get(id));
  return walls.flatMap((source) => {
    const entries = WALL_SIDES.flatMap((side) => {
      const wall = { ...wallSideView(source, side), length: wallLength(source) };
      return [...wall.runs].sort(compareRuns).flatMap((run) => {
        const match = members.get(`${source.id}|${side}|${run.id}`);
        return baseEntries(room, wall, run, settings, pathEnds).map((entry) => ({ ...entry, ...match }));
      });
    });
    const remaining = new Set(entries);
    const groups = [];
    for (const first of entries) {
      if (!remaining.delete(first)) continue;
      const connected = [first];
      for (let i = 0; i < connected.length; i += 1) {
        for (const candidate of remaining) {
          if (!links(connected[i], candidate)) continue;
          remaining.delete(candidate);
          connected.push(candidate);
        }
      }
      const members = new Set(connected);
      groups.push(groupSize(entries.filter((entry) => members.has(entry)), settings));
    }
    return groups;
  });
}

function buildFurnitureBaseGroups(room, settings) {
  const { paths, ends } = bandPaths(room, settings);
  const bases = paths.filter(({ kind }) => kind === 'furnitureBase');
  const members = new Map();
  const joins = new Map();
  const join = (a, b) => {
    if (!joins.has(a)) joins.set(a, new Set());
    joins.get(a).add(b);
  };
  for (const path of bases) {
    for (const member of path.segments) {
      if (!member.corner && !member.return) {
        members.set(`${member.wallId}|${member.face}|${member.runId}`, { path, member });
      }
    }
    path.vertices.forEach((vertex, index) => {
      if (vertex.type !== 'joined') return;
      const a = path.segments[index];
      const b = path.segments[(index + 1) % path.segments.length];
      join(a, b);
      join(b, a);
    });
  }
  const against = (a, b) => a.member && ['left', 'right'].some((end) => {
    const rule = ends.get(`${a.member.memberKey ?? a.member.runId}|furnitureBase|${a.path.z}|${end}`);
    return ['cope', 'step'].includes(rule?.type)
      && rule.against?.kind === 'run' && rule.against.id === b.run.id;
  });
  const links = (a, b) => {
    if (!same(a.height, b.height)) return false;
    if (a.wall.side !== b.wall.side) {
      return Math.min(a.runEnd, b.runEnd) > Math.max(a.runStart, b.runStart);
    }
    return Boolean(joins.get(a.member)?.has(b.member)) || against(a, b) || against(b, a);
  };
  return groupsFromEntries(room, settings, members, links, ends);
}
