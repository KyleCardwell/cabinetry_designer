import { CABINET_TYPE_IDS } from './constants.js';
import { faceFrontOffset, frontDepth, runBackOffset } from './corners.js';
import { findLeaf } from './cellTree.js';
import { isAssembly } from './assemblies.js';
import { edgeLeaves } from './grid.js';
import { wallSideOf } from './wallSides.js';

const EPSILON = 1e-6;

/** The beside uppers' finished front, measured from the hood's back, capped at the region bottom. */
export function autoTopDepth(room, wall, run, bottomDepth, settings) {
  const back = runBackOffset(run);
  const neighbors = wall.runs.filter((other) => other.id !== run.id && !other.assembly
    && other.cabinetTypeId === CABINET_TYPE_IDS.UPPER && wallSideOf(other) === wallSideOf(run)
    && Math.min(run.z + run.height, other.z + other.height) - Math.max(run.z, other.z) > EPSILON
    && (Math.abs(other.x + other.width - run.x) <= settings.adjacentRunGap + EPSILON
      || Math.abs(other.x - run.x - run.width) <= settings.adjacentRunGap + EPSILON));
  const depth = neighbors.length
    ? Math.max(...neighbors.map((other) => frontDepth(other, settings) - back))
    : settings.upperDepth + (run._frame?.thickness ?? faceFrontOffset(run, settings));
  return Math.min(bottomDepth, depth);
}

function regionDepths(room, wall, run, leaf, settings) {
  const bottomDepth = Math.min(leaf?.depth ?? run.depth, run.depth);
  const topDepth = leaf?.shape?.type === 'sloped'
    ? Math.min(leaf.shape.topDepth ?? autoTopDepth(room, wall, run, bottomDepth, settings), run.depth)
    : bottomDepth;
  return { bottomDepth, topDepth };
}

/** Finished front at the run's top, resolved from the stored grid before layout or bands. */
export function runTopFront(room, wall, run, settings) {
  if (!isAssembly(run)) return frontDepth(run, settings);
  const depths = edgeLeaves(run.grid, 'top').filter((leaf) => leaf.kind !== 'void')
    .map((leaf) => regionDepths(room, wall, run, leaf, settings).topDepth);
  return runBackOffset(run) + (depths.length ? Math.max(...depths) : run.depth);
}

/** Resolve assembly regions once for every drawing view; all depths end at the finished front. */
export function assemblyRegions(room, wall, run, cells, settings) {
  const back = runBackOffset(run);
  return cells.pieces.filter((piece) => piece.role === 'item' && piece.kind !== 'void').map((piece) => {
    const leaf = findLeaf(run.grid, piece.id);
    const { bottomDepth, topDepth } = regionDepths(room, wall, run, leaf, settings);
    const { id, kind, x, z, width, height } = piece;
    return {
      id, kind, x, z, width, height, back, front: back + Math.max(bottomDepth, topDepth), bottomDepth, topDepth,
      ...(bottomDepth !== topDepth ? { outline: [
        [back, z, 0], [back + bottomDepth, z, 0], [back + topDepth, z + height, 0], [back, z + height, 0],
      ] } : {}),
    };
  });
}
