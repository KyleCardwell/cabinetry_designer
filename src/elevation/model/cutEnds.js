import { cornerAt } from './corners.js';
import { combinedViewOf } from './combinedElevations.js';
import { wallFrame, wallLength } from './geometry.js';
import { resolveWall } from './room.js';
import { wallBuiltEnds } from './wallEndPanels.js';

export const CUT_END_CLEAR = 6;

function classifyEnds(room, view, gaps, ignoreOverride) {
  const source = view.sideSource ?? view;
  const frame = wallFrame(room, view);
  const builtEnds = wallBuiltEnds(view);
  return Object.fromEntries(['left', 'right'].map((side) => {
    const endpoint = side === 'left' ? frame.leftEndpoint : frame.rightEndpoint;
    return [side, cornerAt(room, view, side).type === 'open'
      && !source.endPanels?.[endpoint]
      && builtEnds[endpoint] === 0
      && gaps[side] > CUT_END_CLEAR
      && (ignoreOverride || source.realEnds?.[endpoint] !== true)];
  }));
}

/** Classify free wall ends with no nearby run on this resolved elevation face. */
export function cutEnds(room, view, { ignoreOverride = false } = {}) {
  if (!view.runs.length) return { left: false, right: false };

  return classifyEnds(room, view, {
    left: Math.min(...view.runs.map((run) => run.x)),
    right: wallLength(view) - Math.max(...view.runs.map((run) => run.x + run.width)),
  }, ignoreOverride);
}

/** Judge run proximity across the whole elevation, keeping each face's end conditions. */
export function faceCutEnds(room, wall, side, { ignoreOverride = false } = {}) {
  const view = resolveWall(room, wall, side);
  const combined = combinedViewOf(room, wall.id, side);
  if (!combined) return cutEnds(room, view, { ignoreOverride });

  const runs = combined.faces.flatMap((face) => {
    const source = room.walls.find((candidate) => candidate.id === face.wallId);
    return resolveWall(room, source, face.side).runs.map((run) => ({
      x: face.dx + run.x,
      width: run.width,
    }));
  });
  if (!runs.length) return { left: false, right: false };

  const face = combined.faces.find((candidate) => candidate.wallId === wall.id && candidate.side === side);
  const distance = (x) => Math.min(...runs.map((run) => Math.max(run.x - x, x - run.x - run.width, 0)));
  return classifyEnds(room, view, {
    left: distance(face.dx),
    right: distance(face.dx + face.length),
  }, ignoreOverride);
}
