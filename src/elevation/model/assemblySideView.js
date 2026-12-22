import { runBackOffset } from './corners.js';
import { omitRepeatedColumns } from './endViewDimensions.js';
import { seenRun, seenRunParts, takeDoorDetails } from './endViewParts.js';

const EPSILON = 1e-6;

/** The selected assembly alone, seen from its left with its back at depth zero. */
export function assemblySideDrawing(room, wall, run, settings) {
  const key = `assembly:${wall.id}:${run.id}`;
  const back = runBackOffset(run);
  const entry = seenRun(room, wall, run, 'left', settings);
  entry.pieces = entry.pieces.filter((piece) => !piece.wallEndpoint);
  const min = Math.min(0, ...entry.pieces.map(({ back: depth }) => depth - back));
  const length = Math.max(run.depth, ...entry.pieces.map(({ front }) => front - back));
  const { parts, shapes } = seenRunParts(room, wall.sideSource ?? wall, entry, settings, {
    key, xOf: (depth) => depth - back, sOf: (_, x) => x, fromLeft: true, min, total: length, panels: [],
  });
  const bounds = { left: 0, right: run.depth, bottom: run.z, top: run.z + run.height };
  for (const { x, z, width, height } of parts) {
    bounds.left = Math.min(bounds.left, x);
    bounds.right = Math.max(bounds.right, x + width);
    bounds.bottom = Math.min(bounds.bottom, z);
    bounds.top = Math.max(bounds.top, z + height);
  }
  return {
    key, parts, shapes, doorDetails: takeDoorDetails(room, parts), length, height: bounds.top,
    wallPlane: 0, sides: { left: true, right: false, top: false }, bounds,
  };
}

/** Region depths and neighboring region edges, without floor or ceiling dimensions. */
export function assemblySideChains(run, regions, drawing) {
  const bottomDepth = Math.max(0, ...regions.map(({ bottomDepth }) => bottomDepth));
  const topDepth = Math.max(0, ...regions.filter(({ z, height }) => (
    Math.abs(z + height - run.z - run.height) <= EPSILON
  )).map(({ topDepth }) => topDepth));
  const edges = [...new Set([run.z, run.z + run.height,
    ...regions.flatMap(({ z, height }) => [z, z + height])])].sort((a, b) => a - b);
  const columns = {
    inner: edges.slice(1).map((end, index) => ({ kind: 'piece', start: edges[index], end })),
    middle: [{ kind: 'run', start: run.z, end: run.z + run.height }],
    outer: [],
  };
  omitRepeatedColumns(columns);
  return {
    below: [bottomDepth > EPSILON ? [{ kind: 'depth', start: 0, end: bottomDepth }] : []],
    above: [topDepth > EPSILON && Math.abs(topDepth - bottomDepth) > EPSILON
      ? [{ kind: 'depth', start: 0, end: topDepth }] : []],
    heights: { side: drawing.sides.right ? 'left' : 'right', columns },
  };
}
