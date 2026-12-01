import { doorSection, doorSectionDimensions } from './doorSection.js';
import { sectionProfileBounds } from './sectionProfiles.js';
import { shapeOutlines } from './sectionProfileOutline.js';
import { formatInches, round6 } from './units.js';

const closedLoops = (geometry) => shapeOutlines(geometry)
  .map(({ outline }) => ({ closed: true, points: outline }));

/** The door's half section, dimensions and profile labels for the sheet spec box. */
export function doorSectionSketch(style, design, profiles) {
  if (!['five_piece', 'slab'].includes(design?.construction)) return null;
  const section = doorSection(style, design, profiles);
  if (section === null) return null;

  const body = closedLoops(section.body);
  const start = round6(-style.thickness);
  const dims = [{ side: 'left', start, end: 0, text: formatInches(style.thickness) }];
  const slab = design.construction === 'slab';
  if (!slab) dims.push({
    side: 'right', start, end: round6(-(style.thickness - style.panel.thickness)),
    text: formatInches(style.panel.thickness),
  });
  const { below, above } = doorSectionDimensions(style, design, profiles);
  for (const [side, chain] of [['bottom', below], ['top', above]]) {
    dims.push(...chain.map(({ from, to, value }) => ({
      side, start: round6(from), end: round6(to), text: formatInches(value),
    })));
  }

  const openX = round6(slab ? Math.max(...body.flatMap(({ points }) => points.map(([x]) => x)))
    : style.stiles.left + 3);
  const labels = design.slots.flatMap((slot) => {
    const placed = section.placed.filter((item) => item.slot === slot);
    if (placed.length) return placed.map((item) => {
      const { minX, maxX, maxY } = sectionProfileBounds(item);
      return { text: item.name.toUpperCase(), x0: round6(minX), x1: round6(maxX), top: round6(maxY) };
    });
    if (slot === 'applied' || style.profiles?.[slot] != null) return [];
    if (slot === 'outside') return [{ text: design.profileNames.outside.toUpperCase(), x0: 0, x1: 0, top: 0 }];
    const x = round6(style.stiles.left);
    if (!slab && slot === 'inside') return [{ text: design.profileNames.inside.toUpperCase(), x0: x, x1: x, top: 0 }];
    if (!slab && slot === 'panel' && style.panel.type === 'flat') return [{
      text: design.profileNames.flatPanel.toUpperCase(), x0: x, x1: openX,
      top: round6(-(style.thickness - style.panel.thickness)),
    }];
    return [];
  });

  return {
    body,
    cuts: section.cuts.flatMap(({ geometry }) => closedLoops(geometry)),
    applied: section.placed.flatMap(({ geometry }) => shapeOutlines(geometry)
      .filter(({ closed }) => closed)
      .map(({ outline }) => ({ closed: true, points: outline }))),
    openX,
    dims,
    labels,
  };
}
