import { placePanelDetail, runEndPanelDetail, wallEndPanelDetail } from './doorDetails.js';
import { transformOutline } from './sectionProfileOutline.js';

/** `wall:<wallId>:<endpoint>` for a free wall end, `run:<runId>:<side>` for a run end. */
export function endViewKey(end) {
  return end.kind === 'wall' ? `wall:${end.wallId}:${end.endpoint}` : `run:${end.runId}:${end.side}`;
}

/** The end an end-panel piece belongs to (EV2): its wall end, else the run's end seen on `side`. */
export function panelOfPiece(piece, wallId, runId, side) {
  return piece.wallEndpoint
    ? endViewKey({ kind: 'wall', wallId, endpoint: piece.wallEndpoint })
    : endViewKey({ kind: 'run', runId, side });
}

/** An end-view end panel's door detail, mapped through the part's own depth → x and cut to its drawn range (DM8). */
export function endPanelDetail(room, settings, wallView, run, end, piece, xOf, x, width) {
  const detail = piece.wallEndpoint
    ? wallEndPanelDetail(room, wallView, piece.wallEndpoint,
      { width: piece.front - piece.back, z: piece.z, height: piece.height }, settings)
    : runEndPanelDetail(room, wallView, run, end, settings);
  if (!detail) return {};
  const placed = placePanelDetail(detail,
    (u) => xOf(end === 'left' ? piece.back + u : piece.front - u), [x, x + width]);
  return placed ? { doorDetail: placed } : {};
}

/**
 * One `runEndView` / `runSide` piece as a payload part. `xOf` maps the piece's depth to x, `[min, max]` clips it,
 * `x` / `width` are its already clipped extent, `back` / `front` its near and far edges along the wall.
 */
export function endPiecePart({ room, settings, wallView, run, end, piece, id, kind, xOf, min, max,
  x, width, back, front, asEnd, translucent }) {
  const clamp = (value) => Math.min(max, Math.max(min, value));
  return {
    id, kind, runId: run.id,
    x, z: piece.z, width, height: piece.height,
    back, front,
    coversBoxEdges: false,
    ...(piece.outline ? { outline: transformOutline(piece.outline, ([depth, z]) => [
      clamp(xOf(depth)), z,
    ], xOf(1) < xOf(0)) } : {}),
    // Bands in a section are outlines; seen end-on they are solid and hide this face's parts behind them (D9.1).
    ...(translucent ? { opaque: false } : {}),
    ...(asEnd && piece.piece === 'end_panel'
      ? endPanelDetail(room, settings, wallView, run, end, piece, xOf, x, width) : {}),
    // FX5.1 / D9: a returned band's profile lines run across the end.
    ...(piece.lines?.length ? { lines: piece.lines.map(({ back: from, front: to, z }) => {
      const [x1, x2] = [xOf(from), xOf(to)].map(clamp);
      return { x1: Math.min(x1, x2), z1: z, x2: Math.max(x1, x2), z2: z };
    }) } : {}),
  };
}
