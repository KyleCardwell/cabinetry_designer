import { hasVisibleBadgeSpot, placePartBadges } from './badgePlacement.js';
import { badgeBlockers } from './elevationPartNumbers.js';
import { badgeText } from './partNumbers.js';

/** One badge per side-view part, on its largest piece when it has a face and return. */
export function endViewPartNumbers(drawing, byKey, { sizeOf, gap }) {
  const largest = new Map();
  for (const part of drawing.parts) {
    if (!byKey.has(part.numberKey)) continue;
    const previous = largest.get(part.numberKey);
    if (!previous || part.width * part.height > previous.width * previous.height) {
      largest.set(part.numberKey, part);
    }
  }
  const badges = drawing.parts.filter((part) => largest.get(part.numberKey) === part).map((part) => {
    const text = badgeText(byKey, part.numberKey);
    return {
      key: part.numberKey, text, ...sizeOf(text),
      rect: { x: part.x, z: part.z, width: part.width, height: part.height },
      prefer: { x: part.x + part.width / 2, z: part.z + part.height / 2 },
      axis: 'free', blockers: badgeBlockers(drawing.parts, part.id),
    };
  }).filter((badge) => hasVisibleBadgeSpot(badge, gap));
  return placePartBadges(badges, { gap });
}
