import { round6 } from './units.js';

export const LEADER_BULGE = 0.3;

/** Sample the same counter-clockwise bulge arc used by the detail leaders. */
export function leaderArcPoints(start, end, bulge = LEADER_BULGE, segments = 12) {
  const [x1, z1] = start;
  const [x2, z2] = end;
  const dx = x2 - x1;
  const dz = z2 - z1;
  const d = Math.hypot(dx, dz);
  if (bulge === 0 || d === 0) return [start, end];

  const theta = 4 * Math.atan(bulge);
  const r = d / (2 * Math.sin(theta / 2));
  const offset = r * Math.cos(theta / 2);
  const cx = (x1 + x2) / 2 - dz / d * offset;
  const cz = (z1 + z2) / 2 + dx / d * offset;
  const a0 = Math.atan2(z1 - cz, x1 - cx);
  return Array.from({ length: segments + 1 }, (_, i) => {
    if (i === 0) return start.map(round6);
    if (i === segments) return end.map(round6);
    const angle = a0 + theta * i / segments;
    return [round6(cx + r * Math.cos(angle)), round6(cz + r * Math.sin(angle))];
  });
}
