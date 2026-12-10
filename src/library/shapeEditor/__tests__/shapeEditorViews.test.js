import { expect, it } from 'vitest';
import { newShape, shapeViewAsSeen } from '../../../elevation/model/libraryShapes.js';
import { shapeViewProfileAsSeen, withShapeViewAsSeen, withoutShapeView } from '../shapeEditorViews.js';

it('stores as-seen Back and Left edits in world coordinates and restores mirrored fallbacks (PL6)', () => {
  const shape = newShape([], 'shape');
  for (const view of ['back', 'left']) {
    const profile = shapeViewProfileAsSeen(shape, view);
    profile.geometry = {
      units: 'in', points: { a: [2, 0], b: [4, 0] },
      loops: [{ id: 'arc', closed: false, segs: [
        { type: 'arc', from: 'a', to: 'b', center: [3, 0], ccw: true },
      ] }],
    };
    const applied = withShapeViewAsSeen(shape, view, profile);
    expect(applied.views[view].points.a).toEqual([-2, 0]);
    expect(applied.views[view].loops[0].segs[0]).toMatchObject({ center: [-3, 0], ccw: false });
    expect(shapeViewAsSeen(applied, view)).toEqual(profile.geometry);
    const fallback = withoutShapeView(applied, view);
    expect(Object.hasOwn(fallback.views, view)).toBe(false);
    expect(shapeViewProfileAsSeen(fallback, view).geometry).toEqual(shapeViewAsSeen(shape, view));
  }
});
