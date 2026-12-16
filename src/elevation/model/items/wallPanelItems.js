import { wallPanelThickness } from '../panelThickness.js';
import { formatSize } from './format.js';
import { nosingNote, orderedThickness } from './shared.js';

/** Drawn wall-panel thickness shared by nosing notes and vendor rules. */
export function wallPanelDrawnThickness(part, context, { room, settings }) {
  return wallPanelThickness(room, context.wall, settings)[context.endpoint];
}

/** Finished numeric dimensions shared by shipping sizes and sheet blanks. */
export function wallPanelSize(part, context, { room, settings }) {
  const { wall, endpoint, style } = context;
  // Ordered across the wall end: front runs' depth, the wall, and back runs' depth (or the fitted span).
  const { panel } = context;
  const width = context.fit.hi === undefined ? panel.front.depth + panel.thickness + panel.back.depth
    : context.fit.hi - context.fit.lo;
  const scribe = context.scribe();
  const returned = context.scribe(':return-front', ':return-back');
  return [width + scribe.back + scribe.front,
    part.height + Math.max(scribe.bottom, returned.bottom) + Math.max(scribe.top, returned.top),
    context.fit.returns?.length ? context.fit.returnDepth + (endpoint === 'start' ? returned.right : returned.left)
    : orderedThickness(wallPanelThickness(room, wall, settings)[endpoint], style)];
}

export const wallPanelItems = {
  kinds: ['wall_end_panel'],
  description() {
    return 'Wall End Panel';
  },
  size(part, context, { room, settings }) {
    return formatSize(...wallPanelSize(part, context, { room, settings }));
  },
  notes(part, context, { room, settings }) {
    const { style } = context;
    const groups = {};
    const count = context.fit.returns?.length ?? 0;
    groups[8] = count === 2 ? 'C-shape' : count === 1 ? 'L-shape' : null;
    const drawn = wallPanelDrawnThickness(part, context, { room, settings });
    groups[11] = nosingNote(drawn, style);
    return groups;
  },
};
