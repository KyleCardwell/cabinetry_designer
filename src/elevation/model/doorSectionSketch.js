import { doorSection, doorSectionDimensions } from './doorSection.js';
import { doorProfileOffsets } from './doorProfileLines.js';
import { sectionProfileBounds } from './sectionProfiles.js';
import { shapeOutlines } from './sectionProfileOutline.js';
import { formatInches, round6 } from './units.js';

/** Section inches of slab drawn in the spec box sketch (SL4.6). */
const SLAB_SKETCH_WIDTH = 6;

const closedLoops = (geometry) => shapeOutlines(geometry)
  .map(({ outline }) => ({ closed: true, points: outline }));

/** The door's half section, dimensions and profile labels for the sheet spec box. */
export function doorSectionSketch(style, design, profiles) {
  if (!['five_piece', 'slab'].includes(design?.construction)) return null;
  const section = doorSection(style, design, profiles);
  if (section === null) return null;

  const slab = design.construction === 'slab';
  let body = closedLoops(section.body);
  if (slab) {
    // SL4.6: a slab sketch shows about as much door as a five-piece one (stile + 3"), never less.
    const right = Math.max(...body.flatMap(({ points }) => points.map(([x]) => x)));
    if (right < SLAB_SKETCH_WIDTH) body = body.map((loop) => ({ ...loop,
      points: loop.points.map((point) => (point[0] >= right - 1e-6 ? [SLAB_SKETCH_WIDTH, ...point.slice(1)] : point)) }));
  }
  const start = round6(-style.thickness);
  const dims = [{ side: 'left', start, end: 0, text: formatInches(style.thickness) }];
  if (!slab) dims.push({
    side: 'right', start, end: round6(-(style.thickness - style.panel.thickness)),
    text: formatInches(style.panel.thickness),
  });
  const { below, above } = doorSectionDimensions(style, design, profiles);
  const hasAppliedProfile = doorProfileOffsets(style, design, profiles).applied
    .some(({ profileId }) => profileId !== null);
  const bottom = below.filter(({ label }) => label !== 'molding');
  const top = hasAppliedProfile ? above.filter(({ label }) => label === 'flat') : [];
  for (const [side, chain] of [['bottom', bottom], ['top', top]]) {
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
      const width = maxX - minX;
      const text = `${width > 0 ? `${formatInches(width)} ` : ''}${item.name.toUpperCase()}`;
      return { text, x0: round6(minX), x1: round6(maxX), top: round6(maxY) };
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
  if (slab) labels.push({ text: (design.profileNames.slab ?? 'Slab').toUpperCase(), x0: 0, x1: openX, top: 0 });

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
