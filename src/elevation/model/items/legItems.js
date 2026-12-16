import { formatSize } from './format.js';
import { TYPE_LABELS } from './shared.js';

/** Finished numeric dimensions shared by shipping sizes and sheet blanks. */
export function legSize(part, context) {
  const scribe = context.scribe();
  if (part.kind === 'leg_panel' || part.kind === 'leg_filler') {
    const { depth, bounds, thickness, orderedDepth, returns, returnDepth } = context.fill;
    const returned = context.scribe(':return', ':return-front', ':return-back');
    const height = bounds.height + Math.max(scribe.bottom, returned.bottom) + Math.max(scribe.top, returned.top);
    return part.kind === 'leg_filler'
      ? [bounds.width + scribe.left + scribe.right, height, orderedDepth + returned.back]
      : [depth + scribe.back + scribe.front, height,
        returns?.length ? returnDepth + returned[context.fill.side === 'left' ? 'right' : 'left'] : thickness];
  }
  const { w, h, d } = context.leg.size;
  return [w, h + (context.leg.leg.height === 'feet' ? 0 : scribe.bottom), d];
}

export const legItems = {
  kinds: ['leg', 'leg_panel', 'leg_filler'],
  description(part, context) {
    const type = TYPE_LABELS[context.run?.cabinetTypeId];
    switch (part.kind) {
      case 'leg': return context.leg.leg.height === 'feet' ? 'Foot' : 'Leg';
      case 'leg_panel': return `${type} End Panel`;
      case 'leg_filler': return `${type} Filler`;
    }
  },
  size(part, context) {
    return formatSize(...legSize(part, context));
  },
  notes(part, context) {
    const groups = {};
    if (part.kind === 'leg_panel') {
      const count = context.fill.returns?.length ?? 0;
      groups[8] = count === 2 ? 'C-shape' : count === 1 ? 'L-shape' : null;
    } else if (part.kind === 'leg_filler') {
      const { orderedDepth, thickness } = context.fill;
      groups[8] = orderedDepth > thickness ? 'L-shape' : null;
    }
    return groups;
  },
};
