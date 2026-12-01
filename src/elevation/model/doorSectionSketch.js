import { doorSection } from './doorSection.js';
import { sectionProfileBounds } from './sectionProfiles.js';
import { shapeOutlines } from './sectionProfileOutline.js';
import { formatInches, round6 } from './units.js';

const closedLoops = (geometry) => shapeOutlines(geometry)
  .map(({ outline }) => ({ closed: true, points: outline }));

/** The door's half section, dimensions and picked-profile labels for the sheet spec box (SL4.3). */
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
  }, {
    side: 'bottom', start: 0, end: round6(style.stiles.left), text: formatInches(style.stiles.left),
  });

  return {
    body,
    cuts: section.cuts.flatMap(({ geometry }) => closedLoops(geometry)),
    applied: section.placed.flatMap(({ geometry }) => shapeOutlines(geometry)
      .filter(({ closed }) => closed)
      .map(({ outline }) => ({ closed: true, points: outline }))),
    openX: round6(slab ? Math.max(...body.flatMap(({ points }) => points.map(([x]) => x)))
      : style.stiles.left + 3),
    dims,
    labels: section.placed.map((item) => {
      const { minX, maxX, maxY } = sectionProfileBounds(item);
      return { text: item.name.toUpperCase(), x0: round6(minX), x1: round6(maxX), top: round6(maxY) };
    }),
  };
}
