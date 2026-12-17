import { doorDrawing } from './doorDetails.js';
import { endPiecePart } from './endPieceParts.js';
import { wallFrame } from './geometry.js';
import { endColumnSection } from './returnColumn.js';
import { resolveWall } from './room.js';
import { runEndView } from './runSide.js';
import { runScene } from './runScene.js';
import { wallEndPanels, wallEndpointSide } from './wallEndPanels.js';
import { wallSideOf } from './wallSides.js';

/** Floor drawn past the outermost part on an open side of an end view (EV1). */
export const END_VIEW_PAD = 3;

const EPSILON = 1e-6;
const BODY = new Set(['box', 'faces']);
const FACES = ['front', 'back'];

/** `wall:<wallId>:<endpoint>` for a free wall end, `run:<runId>:<side>` for a run end. */
export function endViewKey(end) {
  return end.kind === 'wall' ? `wall:${end.wallId}:${end.endpoint}` : `run:${end.runId}:${end.side}`;
}

/**
 * One wall or run seen from one end (EV1): the viewer stands just outside the end and looks along the wall, level.
 * A free wall end draws the runs on both faces and the wall end panel; a run end draws that run and every run on the
 * same face not nearer the viewer than its outer edge. Returns { key, end, parts, doorDetails, length, height,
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
      return { face, view, run, side, column,
        pieces: runEndView(room, view, run, side, settings, { returnEnd: true, column }) };
    }));

  // Depth extents (from the reference face) fix the shift that puts the view's start at x 0.
  const depths = runs.flatMap(({ face, pieces }) => pieces.flatMap((piece) => [piece.back, piece.front]
    .map(depthOf(face))));
  if (free && thickness > 0) depths.push(-thickness, 0);
  const [low, high] = depths.length ? [Math.min(...depths), Math.max(...depths)] : [0, 0];
  let shift;
  let total;
  if (free) {
    shift = fromLeft ? END_VIEW_PAD - low : END_VIEW_PAD + high;
    total = high - low + 2 * END_VIEW_PAD;
  } else {
    total = Math.max(0, high) + END_VIEW_PAD;
    shift = fromLeft ? 0 : total;
  }
  const toX = (depth) => (fromLeft ? depth + shift : shift - depth);

  const [min, max] = [0, total];
  const wallKey = (endpoint) => `wall:${wall.id}:${endpoint}`;
  const panels = wallEndPanels(room, wall, settings);

  const parts = [];
  for (const { face, view, run, side, pieces } of runs) {
    const xOf = (depth) => toX(depthOf(face)(depth));
    const scene = pieces.some((piece) => piece.piece === 'end_panel' && !piece.wallEndpoint)
      ? runScene(room, view, run, settings) : null;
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
      } else edges = edges.map((s) => sOf(face, s));
      const [nearS, farS] = fromLeft ? [Math.min(...edges), Math.max(...edges)]
        : [Math.max(...edges), Math.min(...edges)];
      const part = endPiecePart({
        room, settings, wallView: view, run, end: side, piece, xOf, min, max, x, width, asEnd: true,
        id: `${key}:${run.id}:${piece.piece}${piece.idSuffix ?? ''}`,
        kind: BODY.has(piece.piece) ? 'profile' : piece.piece,
        back: fromLeft ? -farS : farS, front: fromLeft ? -nearS : nearS,
        translucent: piece.behind,
      });
      if (piece.piece === 'end_panel') {
        part.panelOf = piece.wallEndpoint ? wallKey(piece.wallEndpoint) : endViewKey({ kind: 'run', runId: run.id, side });
      }
      parts.push(part);
    }
  }

  // A wall with thickness at a free wall end is one wing wall part, its own end nearest.
  if (free && thickness > 0) {
    const x = Math.min(toX(0), toX(-thickness));
    const [nearS, farS] = fromLeft ? [0, length] : [length, 0];
    parts.push({
      id: `${key}:wall:wing_wall`, kind: 'wing_wall', x, z: 0, width: thickness, height: source.height,
      back: fromLeft ? -farS : farS, front: fromLeft ? -nearS : nearS,
      coversBoxEdges: false,
    });
  }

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
    key, end, parts, doorDetails,
    length: total,
    height: source.height,
    wallPlane: toX(0),
    sides: free ? { left: false, right: false, top: false }
      : { left: fromLeft, right: !fromLeft, top: true },
  };
}
