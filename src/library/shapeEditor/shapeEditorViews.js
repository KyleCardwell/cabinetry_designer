import {
  isShapeDraft, shapeViewAsSeen, shapeViewProfile, withShapeView,
} from '../../elevation/model/libraryShapes.js';
import { mirrorShapeView } from '../../elevation/model/shapeBuilders.js';

export const isMirroredView = (view) => view === 'back' || view === 'left';

export function shapeViewProfileAsSeen(shape, view) {
  const profile = shapeViewProfile(shape, view);
  return profile && { ...profile, geometry: shapeViewAsSeen(shape, view) };
}

/** The canvas edits as-seen coordinates; the shape always stores world coordinates. */
export function withShapeViewAsSeen(shape, view, profile) {
  if (shape?.builder && isMirroredView(view)) return null;
  return withShapeView(shape, view, profile && {
    ...profile, geometry: isMirroredView(view) ? mirrorShapeView(profile.geometry) : profile.geometry,
  });
}

export function withoutShapeView(shape, view) {
  if (!isShapeDraft(shape) || !isMirroredView(view) || shape.builder) return null;
  const views = { ...shape.views };
  delete views[view];
  return { ...shape, views };
}
