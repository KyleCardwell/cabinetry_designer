import { doorSection } from './doorSection.js';
import { shapeOutlines } from './sectionProfileOutline.js';
import { formatInches, round6 } from './units.js';

const closedLoops = (geometry) => shapeOutlines(geometry)
  .map(({ outline }) => ({ closed: true, points: outline }));

/** The door's half section and thickness dimensions for the sheet spec box (SL4.2). */
export function doorSectionSketch(style, design, profiles) {
  if (!['five_piece', 'slab'].includes(design?.construction)) return null;
  const section = doorSection(style, design, profiles);
  if (section === null) return null;

  const body = closedLoops(section.body);
  const bottom = round6(-style.thickness);
  const dims = [{ side: 'left', bottom, top: 0, text: formatInches(style.thickness) }];
  const slab = design.construction === 'slab';
  if (!slab) dims.push({
    side: 'right', bottom, top: round6(-(style.thickness - style.panel.thickness)),
    text: formatInches(style.panel.thickness),
  });

  return {
    body,
    cuts: section.cuts.flatMap(({ geometry }) => closedLoops(geometry)),
    applied: section.placed.flatMap(({ geometry }) => shapeOutlines(geometry)
      .filter(({ closed }) => closed)
      .map(({ outline }) => ({ closed: true, points: outline }))),
    openX: round6(slab ? Math.max(...body.flatMap(({ points }) => points.map(([x]) => x)))
      : style.stiles.left + 1.5),
    dims,
  };
}
