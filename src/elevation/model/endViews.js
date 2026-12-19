import { buildCacheFor } from './buildCache.js';
import { combinedCornerShapes, cornerShapes } from './cornerParts.js';
import { doorDrawing } from './doorDetails.js';
import { drawingElevationFaces, faceParts } from './drawingPayload.js';
import { plotScale } from './drawingScale.js';
import { badgeWidth } from './elevationPartNumbers.js';
import { endCandidates, endSignature } from './endViewCandidates.js';
import { faceFeatures, joinIslandBands } from './endViewExtras.js';
import { endViewDimensions } from './endViewDimensions.js';
import { endViewPartNumbers } from './endViewPartNumbers.js';
import { endPiecePart, endViewKey } from './endPieceParts.js';
import { endFixtureParts, endLegParts, endRunFixtures, endRunLegs, endWallFront, legEndEdges, recessJoinedBases } from './endViewShapes.js';
import { wallFrame } from './geometry.js';
import { partNumbers, wallEndPanelPartKey } from './partNumbers.js';
import { endColumnSection } from './returnColumn.js';
import { resolveWall } from './room.js';
import { runEndView } from './runSide.js';
import { runScene } from './runScene.js';
import { wallEndPanels, wallEndpointSide } from './wallEndPanels.js';
import { elevationKey, elevationLeadKey, elevationLetters } from './topology.js';
import { wallSideOf } from './wallSides.js';

/** Floor drawn past the outermost part on an open side of an end view (EV1). */
export const END_VIEW_PAD = 3;

const EPSILON = 1e-6;
const BODY = new Set(['box', 'faces']);
const FACES = ['front', 'back'];

export { endViewKey };

/**
 * One wall or run seen from one end (EV1): the viewer stands just outside the end and looks along the wall, level.
 * A free wall end draws the runs on both faces and the wall end panel; a run end draws that run and every run on the
 * same face not nearer the viewer than its outer edge. Returns { key, end, parts, shapes, doorDetails, length, height,
 * wallPlane, sides } or null when the wall or run isn't there.
 */
export function endViewDrawing(room, end, settings) {
  const wall = room.walls.find(({ id }) => id === end.wallId);
  if (!wall) return null;
  const source = wall.sideSource ?? wall;
  const key = endViewKey(end);
  const free = end.kind === 'wall';
  const length = wallFrame(room, wall).length;
  const thickness = source.thickness > 0 ? source.thickness : 0;
  const subject = free ? null : source.runs.find(({ id }) => id === end.runId);
  if (!free && !subject) return null;

  // The reference face fixes depth zero and which way x grows.
  const refFace = free ? 'front' : wallSideOf(subject);
  const viewer = free ? wallEndpointSide(room, wall, end.endpoint, refFace) : end.side;
  const fromLeft = viewer === 'left';
  const faces = free ? FACES : [refFace];
  const views = new Map(faces.map((face) => [face, resolveWall(room, wall, face)]));
  const sideOn = (face) => free ? wallEndpointSide(room, wall, end.endpoint, face) : end.side;
  const depthOf = (face) => (depth) => (face === refFace ? depth : -(thickness + depth));
  /** A position along a face as a position along the reference face. */
  const sOf = (face, s) => (face === refFace ? s : length - s);

  // The runs drawn, with their end side on their own face.
  const runs = faces.flatMap((face) => views.get(face).runs
    .filter((run) => run.height > 0)
    .filter((run) => {
      if (free) return true;
      const [near, far] = [sOf(face, run.x), sOf(face, run.x + run.width)];
      const nearEdge = fromLeft ? Math.min(near, far) : Math.max(near, far);
      const outer = fromLeft ? subject.x : subject.x + subject.width;
      return fromLeft ? nearEdge >= outer - EPSILON : nearEdge <= outer + EPSILON;
    })
    .map((run) => {
      const view = views.get(face);
      const side = sideOn(face);
      const column = endColumnSection(room, view, run, side, settings);
      return { face, view, run, side, column, ...endRunLegs(room, view, run, side, settings),
        fixtures: endRunFixtures(room, view, run, settings),
        pieces: runEndView(room, view, run, side, settings, { returnEnd: true, column }) };
    }));

  // Projections and soffits on the faces shown; a run end skips those wholly nearer than the subject's outer edge.
  const features = faces.flatMap((face) => faceFeatures(views.get(face)).filter((feature) => {
    if (free) return true;
    const [near, far] = [sOf(face, feature.s0), sOf(face, feature.s1)];
    const outer = fromLeft ? subject.x : subject.x + subject.width;
    return fromLeft ? Math.max(near, far) > outer + EPSILON : Math.min(near, far) < outer - EPSILON;
  }).map((feature) => ({ ...feature, face })));

  // Depth extents (from the reference face) fix the shift that puts the view's start at x 0.
  const depths = runs.flatMap(({ face, pieces }) => pieces.flatMap((piece) => [piece.back, piece.front]
    .map(depthOf(face))));
  const itemDepths = runs.flatMap(({ face, legs, fills, fixtures }) => [...legs, ...fills, ...fixtures].flatMap(({ back, front }) =>
    [back, front].map(depthOf(face))));
  depths.push(...itemDepths);
  depths.push(...features.flatMap(({ face, depth }) => [0, depth].map(depthOf(face))));
  if (free && thickness > 0) depths.push(-thickness, 0);
  const [low, high] = depths.length ? [Math.min(...depths), Math.max(...depths)] : [0, 0];
  let shift;
  let total;
  if (free) {
    shift = fromLeft ? END_VIEW_PAD - low : END_VIEW_PAD + high;
    total = high - low + 2 * END_VIEW_PAD;
  } else {
    const itemBack = Math.min(0, ...itemDepths);
    total = Math.max(0, high) - itemBack + END_VIEW_PAD;
    shift = fromLeft ? -itemBack : total + itemBack;
  }
  const toX = (depth) => (fromLeft ? depth + shift : shift - depth);

  const [min, max] = [0, total];
  const wallKey = (endpoint) => `wall:${wall.id}:${endpoint}`;
  const panels = wallEndPanels(room, wall, settings);

  const parts = [];
  const shapes = [];
  const floorLegParts = [];
  for (const entry of runs) {
    const { face, view, run, side, pieces, floorLegs } = entry;
    const xOf = (depth) => toX(depthOf(face)(depth));
    const scene = pieces.some((piece) => piece.piece === 'end_panel' && !piece.wallEndpoint)
      ? runScene(room, view, run, settings) : null;
    // A run's end panel hides its own box: the box, faces and panel pieces start at the panel's inner face (EV3.1).
    const own = scene?.drawnPieces.find(({ id, kind }) => id === `${run.id}:${side}` && kind === 'end_panel');
    for (const piece of pieces) {
      const xs = [xOf(piece.back), xOf(piece.front)].map((x) => Math.min(max, Math.max(min, x)));
      const x = Math.min(...xs);
      const width = Math.max(...xs) - x;
      if (width <= EPSILON) continue;
      // The piece's near and far edges along the wall: larger front = nearer the viewer.
      let edges = [run.x, run.x + run.width];
      if (piece.piece === 'end_panel') {
        const panel = piece.wallEndpoint
          ? panels.find(({ endpoint }) => endpoint === piece.wallEndpoint)
          : null;
        const drawn = scene?.drawnPieces.find(({ id, kind }) => id === `${run.id}:${side}` && kind === 'end_panel');
        if (panel) edges = [panel.front.x, panel.front.x + panel.width].map((s) => sOf('front', s));
        else if (drawn) edges = [drawn.x, drawn.x + drawn.width].map((s) => sOf(face, s));
        else edges = edges.map((s) => sOf(face, s));
      } else {
        edges = legEndEdges(room, settings, entry, piece, own, edges);
        edges = edges.map((s) => sOf(face, s));
      }
      const [nearS, farS] = fromLeft ? [Math.min(...edges), Math.max(...edges)]
        : [Math.max(...edges), Math.min(...edges)];
      const part = endPiecePart({
        room, settings, wallView: view, run, end: side, piece, xOf, min, max, x, width, asEnd: true,
        id: `${key}:${run.id}:${piece.piece}${piece.idSuffix ?? ''}`,
        kind: BODY.has(piece.piece) ? 'profile' : piece.piece,
        back: fromLeft ? -farS : farS, front: fromLeft ? -nearS : nearS,
        translucent: piece.behind,
      });
      part.face = face;
      if (piece.piece === 'end_panel') {
        part.panelOf = piece.wallEndpoint ? wallKey(piece.wallEndpoint) : endViewKey({ kind: 'run', runId: run.id, side });
        part.numberKey = piece.wallEndpoint ? wallEndPanelPartKey(wall.id, piece.wallEndpoint) : `${run.id}:${side}`;
      }
      parts.push(part);
    }
    const added = endLegParts(room, settings, entry,
      { key, xOf, sOf: (s) => sOf(face, s), fromLeft });
    parts.push(...added.parts.map((part) => ({ ...part, face })));
    shapes.push(...added.shapes);
    floorLegParts.push(...added.parts.filter(({ id }) => floorLegs.some(({ leg }) => id === `${key}:${leg.id}`)));
    const plumbing = endFixtureParts(entry, { key, xOf, sOf: (s) => sOf(face, s), fromLeft });
    parts.push(...plumbing.parts.map((part) => ({ ...part, face })));
    shapes.push(...plumbing.shapes);
  }

  for (const { id, kind, face, s0, s1, depth, z, height } of features) {
    const xs = [0, depth].map((d) => toX(depthOf(face)(d))).map((x) => Math.min(max, Math.max(min, x)));
    const x = Math.min(...xs);
    const [nearS, farS] = [sOf(face, s0), sOf(face, s1)].sort((a, b) => fromLeft ? a - b : b - a);
    if (Math.max(...xs) - x <= EPSILON) continue;
    parts.push({ id: `${key}:${face}:${id}`, kind, x, z, width: Math.max(...xs) - x, height,
      back: fromLeft ? -farS : farS, front: fromLeft ? -nearS : nearS, coversBoxEdges: false });
  }

  // A wall with thickness at a free wall end is one wing wall part, its own end nearest.
  if (free && thickness > 0) {
    const x = Math.min(toX(0), toX(-thickness));
    const [nearS, farS] = fromLeft ? [0, length] : [length, 0];
    parts.push({
      id: `${key}:wall:wing_wall`, kind: 'wing_wall', x, z: 0, width: thickness, height: source.height,
      back: fromLeft ? -farS : farS,
      front: endWallFront(parts, panels, end.endpoint, fromLeft, fromLeft ? -nearS : nearS,
        runs.some(({ atEnd }) => atEnd.length)),
      coversBoxEdges: false,
    });
  }

  const joinedParts = free ? recessJoinedBases(joinIslandBands(parts, { nearest: Math.max(fromLeft ? 0 : length,
    ...parts.filter(({ panelOf }) => panelOf?.startsWith('wall:')).map(({ front }) => front)) }), parts, floorLegParts) : parts;
  parts.splice(0, parts.length, ...joinedParts);
  for (const part of parts) delete part.face;

  const doorDetails = [];
  for (const part of parts) {
    const { doorDetail } = part;
    delete part.doorDetail;
    if (!doorDetail || !doorDrawing(room).details) continue;
    const entry = { partId: part.id };
    for (const field of ['openings', 'profileLines', 'miters']) {
      if (doorDetail[field]?.length) entry[field] = doorDetail[field];
    }
    if (entry.openings || entry.profileLines || entry.miters) doorDetails.push(entry);
  }

  return {
    key, end, parts, shapes, doorDetails,
    length: total,
    height: source.height,
    wallPlane: toX(0),
    sides: free ? { left: false, right: false, top: false }
      : { left: fromLeft, right: !fromLeft, top: true },
  };
}

const WHOLE_TOLERANCE = 1 / 16;
const COVER_OVERLAP = 1 / 2;

const overlap = (a0, a1, b0, b1) => Math.min(a1, b1) - Math.max(a0, b0);

/** Whether a nearer opaque part hides `part` by more than 1/2" across and up (EV2). */
function covered(part, parts) {
  return parts.some((other) => other !== part && other.opaque !== false && other.front > part.front + EPSILON
    && overlap(part.x, part.x + part.width, other.x, other.x + other.width) > COVER_OVERLAP
    && overlap(part.z, part.z + part.height, other.z, other.z + other.height) > COVER_OVERLAP);
}

/** The ends whose panel `shapeParts` draw whole, given each end's full panel size; `all` is what could cover them. */
function wholePanels(shapeParts, all, sizes) {
  return shapeParts.filter((part) => {
    const size = part.kind === 'end_panel' && part.panelOf ? sizes.get(part.panelOf) : null;
    return size && Math.abs(part.width - size.width) <= WHOLE_TOLERANCE
      && Math.abs(part.height - size.height) <= WHOLE_TOLERANCE && !covered(part, all);
  }).map(({ panelOf }) => panelOf);
}

/** Which end panels each lettered elevation draws whole, as a Map end key → elevation key (first one wins). */
function elevationPanels(room, settings, sizes) {
  const drawn = new Map();
  for (const { key, wall, side, combined } of drawingElevationFaces(room)) {
    const faces = combined ? combined.faces : [{ key, wallId: wall.id, side }];
    const shapes = combined ? combinedCornerShapes(room, combined, settings) : null;
    for (const face of faces) {
      const faceWall = room.walls.find(({ id }) => id === face.wallId);
      const own = shapes ? shapes.get(face.key) : cornerShapes(room, faceWall, face.side, settings);
      if (!own.some(({ parts }) => parts.some(({ panelOf }) => panelOf))) continue;
      const all = faceParts(room, faceWall, face.side, settings, { cornerShapes: own });
      for (const panelOf of wholePanels(own.flatMap(({ parts }) => parts), all, sizes)) {
        if (!drawn.has(panelOf)) drawn.set(panelOf, key);
      }
    }
  }
  return drawn;
}

/** An end's full panel size, from its own end view (null when it has no panel). */
function panelSize(drawing) {
  const panels = (drawing?.parts ?? []).filter(({ kind, panelOf }) => kind === 'end_panel' && panelOf === drawing.key);
  if (!panels.length) return null;
  const { width, height } = panels.reduce((a, b) => (b.width * b.height > a.width * a.height ? b : a));
  return { width, height };
}

function buildEndViews(room, settings) {
  const candidates = endCandidates(room, settings);
  const known = new Set(candidates.map(({ key }) => key));
  const drawings = new Map(candidates.map(({ key, end }) => [key, endViewDrawing(room, end, settings)]));
  const sizes = new Map(candidates.flatMap(({ key }) => {
    const size = panelSize(drawings.get(key));
    return size ? [[key, size]] : [];
  }));
  const choiceOf = (key) => {
    const stored = room.endViews?.[key];
    return stored === 'on' || stored === 'off' ? stored : 'auto';
  };
  const signatures = new Map();
  const signature = (candidate) => {
    if (!signatures.has(candidate.key)) signatures.set(candidate.key, endSignature(room, candidate, settings));
    return signatures.get(candidate.key);
  };

  // Where each end's panel is already drawn whole: elevations first, then each end view shown.
  const drawnIn = elevationPanels(room, settings, sizes);
  // Returns doesn't draw legs; only another side view can already show an end with legs (EV4).
  for (const { key, hasLegs } of candidates) if (hasLegs) drawnIn.delete(key);
  const shownKeys = new Set();
  const show = (candidate) => {
    shownKeys.add(candidate.key);
    const parts = drawings.get(candidate.key)?.parts ?? [];
    for (const panelOf of wholePanels(parts, parts, sizes)) {
      if (known.has(panelOf) && !drawnIn.has(panelOf)) drawnIn.set(panelOf, candidate.key);
    }
  };
  const results = new Map();
  const finish = (candidate, choice, shown, reason, extra = {}) => results.set(candidate.key, {
    key: candidate.key, end: candidate.end, choice, shown, reason, ...extra, label: candidate.label,
  });

  for (const candidate of candidates) {
    if (choiceOf(candidate.key) !== 'on') continue;
    show(candidate);
    finish(candidate, 'on', true, null);
  }
  // Auto free wall ends first, then Auto run ends by how many different looks their view shows whole (EV3.1).
  const byKey = new Map(candidates.map((candidate) => [candidate.key, candidate]));
  const looksShown = (candidate) => {
    const parts = drawings.get(candidate.key)?.parts ?? [];
    return new Set(wholePanels(parts, parts, sizes).map((key) => byKey.get(key))
      .filter((other) => other?.end.kind === 'run' && !other.auto && choiceOf(other.key) !== 'off')
      .map((other) => signature(other)[0])).size;
  };
  const ranked = candidates.map((candidate, index) => {
    const wanted = candidate.end.kind === 'run' && !candidate.auto && choiceOf(candidate.key) === 'auto';
    return { candidate, index, group: wanted ? 1 : 0, looks: wanted ? looksShown(candidate) : 0 };
  });
  const order = ranked.sort((a, b) => a.group - b.group || b.looks - a.looks || a.index - b.index);
  for (const { candidate } of order) {
    const choice = choiceOf(candidate.key);
    if (choice === 'on') continue;
    if (choice === 'off') {
      finish(candidate, 'off', false, 'off');
    } else if (candidate.auto) {
      finish(candidate, 'auto', false, candidate.auto);
    } else if (drawnIn.has(candidate.key)) {
      finish(candidate, 'auto', false, 'drawn', { in: drawnIn.get(candidate.key) });
    } else {
      const mine = signature(candidate);
      const twin = candidates.find((other) => other.key !== candidate.key
        && (shownKeys.has(other.key) || drawnIn.has(other.key))
        && other.end.kind === candidate.end.kind && signature(other).includes(mine[0]));
      if (twin) {
        finish(candidate, 'auto', false, 'match', { in: twin.key });
      } else {
        show(candidate);
        finish(candidate, 'auto', true, null);
      }
    }
  }
  return candidates.map(({ key }) => results.get(key));
}

/**
 * Every end that could have a view, in order, with whether it is shown and why not (EV2): `{ key, end, choice:
 * 'auto' | 'on' | 'off', shown, reason, in?, label }`. `reason` is null when shown, else 'off', 'sheet', 'closed',
 * 'plain', 'drawn' (`in` is the elevation or end view key showing the panel) or 'match' (`in` is the matching end).
 */
export function endViews(room, settings) {
  const cache = buildCacheFor(room);
  return cache ? cache.byRoom('endViews', room, settings, () => buildEndViews(room, settings))
    : buildEndViews(room, settings);
}

/** The wall elevation owning an end view, and the end's side as that host shows it (EV5.1). */
export function endViewHost(room, end) {
  const wall = room.walls.find(({ id }) => id === end.wallId);
  if (!wall) return null;
  const source = wall.sideSource ?? wall;
  if (end.kind === 'run') {
    const run = source.runs.find(({ id }) => id === end.runId);
    return run ? { key: elevationLeadKey(room, elevationKey(wall.id, wallSideOf(run))), side: end.side } : null;
  }
  const front = elevationLeadKey(room, elevationKey(wall.id, 'front'));
  const face = elevationLetters(room).has(front) ? 'front' : 'back';
  return {
    key: elevationLeadKey(room, elevationKey(wall.id, face)),
    side: wallEndpointSide(room, wall, end.endpoint, face),
  };
}

/** Shown side views use their host's letter, numbered left first, then right (EV5.1). */
export function endViewLetters(room, settings) {
  const hosts = elevationLetters(room);
  const shown = endViews(room, settings).filter(({ shown }) => shown)
    .map((view) => ({ ...view, host: endViewHost(room, view.end) }));
  const letters = new Map();
  for (const [hostKey, letter] of hosts) {
    let next = 1;
    for (const side of ['left', 'right']) {
      for (const { key, host } of shown) {
        if (host?.key !== hostKey || host.side !== side) continue;
        letters.set(key, `${letter}${next}`);
        next += 1;
      }
    }
  }
  return letters;
}

export const endViewTitle = (letter) => `Side View ${letter}`;

/** One shown end view as a payload elevation (EV3); null when its wall or run is gone. */
export function endViewPayload(room, view, letter, settings, byKey = partNumbers(room, settings).byKey) {
  const drawing = endViewDrawing(room, view.end, settings);
  if (!drawing) return null;
  const wall = room.walls.find(({ id }) => id === view.end.wallId);
  const subject = view.end.kind === 'run' ? (wall.sideSource ?? wall).runs.find(({ id }) => id === view.end.runId) : null;
  const scale = plotScale(settings);
  return {
    key: view.key,
    letter,
    wallId: wall.id,
    side: subject ? wallSideOf(subject) : 'front',
    title: endViewTitle(letter),
    wallLabel: view.label,
    length: drawing.length,
    height: drawing.height,
    parts: drawing.parts.map(({ panelOf, numberKey, ...part }) => part), // eslint-disable-line no-unused-vars
    dimensions: endViewDimensions(room, view.end, drawing, settings),
    marks: [],
    doorDetails: drawing.doorDetails,
    ...(drawing.shapes.length ? { shapes: drawing.shapes } : {}),
    partNumbers: endViewPartNumbers(drawing, byKey, {
      sizeOf: (text) => ({ width: badgeWidth(text, scale), height: 3 / 16 * scale }), gap: 1 / 16 * scale,
    }),
    endView: { ...drawing.sides, of: endViewHost(room, view.end).key },
  };
}
