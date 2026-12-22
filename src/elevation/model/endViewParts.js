import { doorDrawing } from './doorDetails.js';
import { endPiecePart, endViewKey } from './endPieceParts.js';
import { endRunFixtures, endRunLegs, endFixtureParts, endLegParts, legEndEdges } from './endViewShapes.js';
import { wallEndPanelPartKey } from './partNumbers.js';
import { endColumnSection } from './returnColumn.js';
import { runEndView } from './runSide.js';
import { runScene } from './runScene.js';

const EPSILON = 1e-6;
const BODY = new Set(['box', 'faces']);

/** One run seen from an end, with its column, legs, fixtures and side-view pieces. */
export function seenRun(room, view, run, side, settings) {
  const column = endColumnSection(room, view, run, side, settings);
  return { face: view.side, view, run, side, column, ...endRunLegs(room, view, run, side, settings),
    fixtures: endRunFixtures(room, view, run, settings),
    pieces: runEndView(room, view, run, side, settings, { returnEnd: true, column }) };
}

/** Project one seen run into the supplied depth and along-face coordinates. */
export function seenRunParts(room, wall, entry, settings, { key, xOf, sOf, fromLeft, total, panels }) {
  const [min, max] = [0, total];
  const wallKey = (endpoint) => `wall:${wall.id}:${endpoint}`;
  const parts = [];
  const shapes = [];
  const floorLegParts = [];
  const { face, view, run, side, pieces, floorLegs } = entry;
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
    const ownSpan = piece.x != null && piece.width != null;
    let edges = ownSpan ? [piece.x, piece.x + piece.width] : [run.x, run.x + run.width];
    if (ownSpan) {
      edges = edges.map((s) => sOf(face, s));
    } else if (piece.piece === 'end_panel') {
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
  return { parts, shapes, floorLegParts };
}

/** Collect enabled door details and remove their internal data from the drawing parts. */
export function takeDoorDetails(room, parts) {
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
  return doorDetails;
}
