import { cornerAt } from './corners.js';
import { wallFrame, wallLength } from './geometry.js';
import { wallBuiltEnds } from './wallEndPanels.js';

export const CUT_END_CLEAR = 6;

/** Classify free wall ends with no nearby run on this resolved elevation face. */
export function cutEnds(room, view, { ignoreOverride = false } = {}) {
  if (!view.runs.length) return { left: false, right: false };

  const source = view.sideSource ?? view;
  const frame = wallFrame(room, view);
  const builtEnds = wallBuiltEnds(view);
  const gaps = {
    left: Math.min(...view.runs.map((run) => run.x)),
    right: wallLength(view) - Math.max(...view.runs.map((run) => run.x + run.width)),
  };
  return Object.fromEntries(['left', 'right'].map((side) => {
    const endpoint = side === 'left' ? frame.leftEndpoint : frame.rightEndpoint;
    return [side, cornerAt(room, view, side).type === 'open'
      && !source.endPanels?.[endpoint]
      && builtEnds[endpoint] === 0
      && gaps[side] > CUT_END_CLEAR
      && (ignoreOverride || source.realEnds?.[endpoint] !== true)];
  }));
}
