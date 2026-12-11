import { boxConstruction } from './boxConstruction.js';
import { cellPieces, cellSideNeighbors, EPSILON, gapReach } from './cells.js';
import { findLeaf } from './cellTree.js';
import { DEFAULT_SETTINGS } from './constants.js';
import { layoutRun } from './faceLayouts.js';
import { isFreeRunEnd } from './runDefaults.js';
import { wallViewForRun } from './wallSides.js';

/** Finished box sides and their sources, using the run's resolved cell rectangles (AO2). */
export function finishedSides(room, wall, run, piece, settings = DEFAULT_SETTINGS) {
  wall = wallViewForRun(wall, run);
  const leaf = findLeaf(run.grid, piece.id) ?? {};
  const construction = boxConstruction(leaf, run, wall);
  const layout = layoutRun(room, wall, run, settings);
  const cells = cellPieces(run, layout, { room, settings });
  const resolved = cells.pieces.find((candidate) => candidate.id === piece.id);
  const neighbors = cellSideNeighbors(cells.pieces, piece.id, gapReach(cells.gaps ?? []));
  const column = layout.pieces.find((candidate) => candidate.id === (resolved?.columnId ?? piece.id));
  const edge = (rectangle, side) => side === 'left' ? rectangle.x : rectangle.x + rectangle.width;
  return Object.fromEntries(['left', 'right'].map((side) => {
    const key = side === 'left' ? 'finLeft' : 'finRight';
    if (construction.sources[key] === 'manual') {
      return [side, { value: construction[key], source: 'manual' }];
    }
    if (!construction[side]) return [side, { value: false, source: 'rule:no-side' }];
    let exposed = false;
    if (neighbors[side].length) {
      exposed = neighbors[side].every((neighbor) => neighbor.kind === 'void');
    } else if (resolved && column) {
      const outer = side === 'left' ? layout.pieces[0] : layout.pieces.at(-1);
      exposed = column === outer
        && Math.abs(edge(resolved, side) - edge(column, side)) <= EPSILON
        && run.ends?.[side]?.type === 'none'
        && isFreeRunEnd(wall, run, side, settings);
    }
    return [side, { value: exposed, source: exposed ? 'rule:exposed' : 'standard' }];
  }));
}
