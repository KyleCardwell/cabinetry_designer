import { BOTTOM_PART_KINDS } from './bottoms.js';
import { plotScale } from './drawingScale.js';
import { round6 } from './units.js';

/** One rail or trough note below the lowest of a run's drawn bottom parts. */
export function runCallout(parts, settings) {
  const target = parts.find(({ kind }) => kind === 'light_rail')
    ?? parts.find(({ kind }) => kind === 'light_trough');
  if (!target) return null;

  const s = plotScale(settings);
  const low = Math.min(...parts.map(({ z }) => z));
  const x = target.x + target.width / 2;
  const textTop = low - 3 / 16 * s;
  return {
    text: target.kind === 'light_rail' ? 'LIGHT RAIL' : 'LIGHT TROUGH',
    x: round6(x),
    z: round6(textTop - 3 / 64 * s),
    leader: {
      x1: round6(x),
      z1: round6(textTop + 1 / 32 * s),
      x2: round6(Math.min(x + 1 / 8 * s, target.x + target.width)),
      z2: round6(target.z + target.height / 2),
    },
  };
}

/** Group below-run parts in face order, including rails behind face frames. */
export function elevationCallouts(parts, settings) {
  const byRun = new Map();
  for (const part of parts) {
    if (!BOTTOM_PART_KINDS.includes(part.kind)) continue;
    if (!byRun.has(part.runId)) byRun.set(part.runId, []);
    byRun.get(part.runId).push(part);
  }
  return [...byRun].flatMap(([runId, bottomParts]) => {
    const callout = runCallout(bottomParts, settings);
    return callout ? [{ runId, ...callout }] : [];
  });
}
