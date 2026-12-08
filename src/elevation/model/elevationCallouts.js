import { BOTTOM_PART_KINDS } from './bottoms.js';
import { plotScale } from './drawingScale.js';
import { round6 } from './units.js';

export const CALLOUT_GAP = 3 / 16;
export const CALLOUT_STEP = 1 / 8;
export const CALLOUT_TEXT = 3 / 32;
export const CALLOUT_LEAD = 1 / 32;

/** Centre a note above or below a part, with an arc leader into it. */
export function calloutAt({ text, target, edge, side }, settings) {
  const s = plotScale(settings);
  const x = target.x + target.width / 2;
  const direction = side === 'above' ? 1 : -1;
  const near = edge + direction * CALLOUT_GAP * s;
  return {
    text,
    x: round6(x),
    z: round6(near + direction * CALLOUT_TEXT / 2 * s),
    leader: {
      x1: round6(x),
      z1: round6(near - direction * CALLOUT_LEAD * s),
      x2: round6(Math.min(x + CALLOUT_STEP * s, target.x + target.width)),
      z2: round6(target.z + target.height / 2),
    },
  };
}

/** Below-run rail or trough first, then the wood top above its widest piece. */
export function runCallouts(parts, settings, { woodTop = false } = {}) {
  const bottomParts = parts.filter(({ kind }) => BOTTOM_PART_KINDS.includes(kind));
  const rail = bottomParts.find(({ kind }) => kind === 'light_rail')
    ?? bottomParts.find(({ kind }) => kind === 'light_trough');
  const top = woodTop ? parts.filter(({ kind }) => kind === 'countertop')
    .reduce((widest, part) => !widest || part.width > widest.width ? part : widest, null) : null;
  return [
    rail && calloutAt({ text: rail.kind === 'light_rail' ? 'LIGHT RAIL' : 'LIGHT TROUGH',
      target: rail, edge: Math.min(...bottomParts.map(({ z }) => z)), side: 'below' }, settings),
    top && calloutAt({ text: 'WOOD TOP', target: top, edge: top.z + top.height, side: 'above' }, settings),
  ].filter(Boolean);
}

/** Adapt the canvas bands to the same parts used by payload callouts. */
export function runBandCallouts(bands, settings) {
  return runCallouts([
    ...bands.bottomParts,
    ...[...bands.countertops, ...bands.topSegments].map((part) => ({ ...part, kind: 'countertop' })),
  ], settings, { woodTop: bands.top.kind === 'wood' });
}

/** Group below-run and countertop parts in face order, including hidden rails. */
export function elevationCallouts(parts, settings, woodTopRunIds = new Set()) {
  const byRun = new Map();
  for (const part of parts) {
    if (!BOTTOM_PART_KINDS.includes(part.kind) && part.kind !== 'countertop') continue;
    if (!byRun.has(part.runId)) byRun.set(part.runId, []);
    byRun.get(part.runId).push(part);
  }
  return [...byRun].flatMap(([runId, runParts]) => runCallouts(runParts, settings,
    { woodTop: woodTopRunIds.has(runId) }).map((callout) => ({ runId, ...callout })));
}
