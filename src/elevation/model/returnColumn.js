// RS3: return sections follow the end column's real box and faces.
// Drawing time only: runSections must never call runScene/layoutRun during layout.
import { EPSILON } from './cells.js';
import { isAssembly } from './assemblies.js';
import { runScene } from './runScene.js';

export function endColumnSection(room, wall, run, end, settings) {
  const scene = runScene(room, wall, run, settings);
  if (isAssembly(run)) return columnSection(scene, run, scene.regions);
  const edge = end === 'left' ? run.x : run.x + run.width;
  const pieces = scene.cells.pieces.filter((piece) => piece.kind === 'cabinet'
    && Math.abs((end === 'left' ? piece.x : piece.x + piece.width) - edge) <= EPSILON);
  return columnSection(scene, run, pieces);
}

/** Box and face spans for any set of cabinet pieces in a drawn column. */
export function columnSection(scene, run, pieces) {
  const ids = new Set(pieces.map((piece) => piece.id));
  if (isAssembly(run)) return { regions: scene.regions.filter(({ id }) => ids.has(id)) };
  if (!pieces.length) return null;
  const span = (rects) => {
    if (!rects.length) return null;
    const z = Math.min(...rects.map((rect) => rect.z));
    return { z, height: Math.max(...rects.map((rect) => rect.z + rect.height)) - z };
  };
  if (!run._frame) {
    return { box: span(pieces), faces: span(pieces.flatMap((piece) => scene.faceLayouts.get(piece.id)?.faces ?? [])) };
  }
  // A frame always covers its boxes: a corner cabinet's frame is in cornerFrames, not the plain regions.
  // Found in neither, `faces` stays undefined and runSections keeps RS1's rule-based faces.
  const frames = [
    ...scene.frames.regions.filter((region) => region.cabinetIds.some((id) => ids.has(id))),
    ...scene.cornerFrames.filter(({ columnId }) => ids.has(columnId)).map(({ frame }) => frame),
  ];
  return { box: span(pieces), faces: span(frames) ?? undefined };
}
