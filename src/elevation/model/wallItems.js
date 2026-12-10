import { shapeView } from './libraryShapes.js';
import { shapeOutlines, transformOutline } from './sectionProfileOutline.js';
import { featuresOn, wallSideFrame } from './wallSides.js';

/** Place library shapes by their 0 point in one wall face's coordinates. */
export function wallItems(room, wall, side, settings) {
  const placed = Object.assign([], { warnings: [] });
  const items = featuresOn('items', wall, side);
  if (!items.length) return placed;
  const { length } = wallSideFrame(room, wall, side);
  for (const item of items) {
    const shape = settings.shapes?.find(({ id }) => id === item.shapeId);
    if (!shape) {
      placed.warnings.push({
        code: 'wall-item-shape-missing', itemId: item.id,
        message: "A wall item's shape is missing from the library.",
      });
      continue;
    }
    const u = item.from === 'left' ? item.x : length - item.x;
    const v = item.gap;
    const z = item.zFrom === 'ceiling' ? wall.height - item.z : item.z;
    const b = shape.box;
    placed.push({
      item, shapeName: shape.name, kind: shape.kind,
      plan: {
        top: z + b.z + b.h,
        loops: shapeOutlines(shapeView(shape, 'plan')).map(({ closed, outline }) => ({
          closed, points: transformOutline(outline, ([x, y]) => [u + x, v - y], true),
        })),
      },
      elevation: {
        bounds: { x: u + b.x, z: z + b.z, width: b.w, height: b.h },
        front: v - b.y, back: v - (b.y + b.d),
        outlines: shapeOutlines(shapeView(shape, 'front')).map(({ closed, outline }) => ({
          closed, outline: transformOutline(outline, ([x, pz]) => [u + x, z + pz]),
        })),
      },
    });
  }
  return placed;
}
