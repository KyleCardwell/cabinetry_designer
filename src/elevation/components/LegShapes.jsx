import { Group, Shape } from 'react-konva';
import { ELEVATION_BG } from '../model/constants.js';
import { screenPartStyle } from '../canvas/screenPartStyle.js';
import { polygonContainsPoint } from '../model/footprints.js';
import { flattenOutline } from '../model/sectionProfileOutline.js';
import { outlineGeometry } from './outlinePath.js';

export default function LegShapes({ legs, transform, onSelect, listening = true, hitOnly = false, onMouseEnter, onMouseLeave }) {
  return legs.map(({ leg, outlines }) => {
    const { stroke, strokeWidth } = screenPartStyle(leg);
    const polygons = outlines.map(({ closed, outline }) => closed
      ? flattenOutline(outline).map(([x, y]) => ({ x, y })) : null);
    const loops = outlines.map((loop, index) => ({
      ...loop,
      outer: loop.closed && !polygons.some((polygon, other) => polygon && other !== index
        && polygons[index].every((point) => polygonContainsPoint(polygon, point))),
      index,
    }));
    // Fill the silhouettes first, keeping internal details visible regardless of library loop order.
    loops.sort((a, b) => Number(b.outer) - Number(a.outer));
    return (
      <Group key={leg.id} listening={listening} onClick={(event) => onSelect?.(event, leg)}
        onMouseEnter={onMouseEnter} onMouseLeave={onMouseLeave}>
        {loops.map(({ closed, outline, outer, index }) => (
          <Shape key={index} {...outlineGeometry(outline, transform, { closed })}
            stroke={stroke} strokeWidth={strokeWidth} strokeEnabled={!hitOnly}
            fill={hitOnly ? 'rgba(0, 0, 0, 0.001)' : ELEVATION_BG} fillEnabled={outer}
            hitStrokeWidth={8} />
        ))}
      </Group>
    );
  });
}
