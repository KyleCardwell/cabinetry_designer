import { frontDepth, runBackOffset } from './corners.js';
import { isAssembly } from './assemblies.js';
import { runTopFront } from './assemblyRegions.js';
import { resolveProfile } from './profile.js';
import { moldingPast, moldingProfiles } from './moldingProfiles.js';
import { nosingProjection, woodTopSection } from './nosing.js';
import { outlineBounds, sectionProfileOutline, transformOutline } from './sectionProfileOutline.js';
import { bandDepths } from './bandDepths.js';
import { runBaseProfile as runBase } from './furnitureBase.js';
import { isCountertop, runMoldings, runTop } from './tops.js';
import { topOverhangs } from './topOverhang.js';
import { cabinetReveals, resolveStyle, runTFiller } from './styles.js';
import { bottomPartSections } from './bottoms.js';

const EPSILON = 1e-6;

/**
 * A run seen from its side (SPEC-42.2): its floor base, box, faces, then the parts below the run (RS2), then its countertop or its top mold and
 * crown, each as { piece, z, height, back, front } with back and front measured from the run's wall face
 * (the plan view's numbers). With a molding profile, outline carries its placed closed loop. Otherwise,
 * the toe kick sits back from the faces by its setback, the faces stand off the box (doors and bumper, or the frame), a top runs past the faces by
 * its overhang or projection, and the top mold stops under the crown. `wall` is the run's resolved face.
 */
export function runSections(room, wall, run, settings, { column = null } = {}) {
  const profile = resolveProfile(settings, room, wall);
  const moldings = moldingProfiles(profile, settings, run);
  const depths = bandDepths(settings);
  const top = runTop(wall, run, profile);
  const back = runBackOffset(run);
  const boxFront = back + run.depth;
  const faces = frontDepth(run, settings);
  const topFront = runTopFront(room, wall, run, settings);
  const boxTop = run.z + run.height;
  const crownZ = boxTop + profile.crownStackHeight - profile.crownHeight;
  const base = runBase(room, wall, run, settings);
  const pieces = [];
  const add = (piece, z, height, from, to) => {
    if (height > EPSILON && to - from > EPSILON) pieces.push({ piece, z, height, back: from, front: to });
  };
  const addMolding = (piece, picked, reference, z, height, front,
    { from = back, overhang = moldings.overhang, faceFront = faces } = {}) => {
    const loop = picked && sectionProfileOutline(picked.geometry);
    if (!loop) {
      add(piece, z, height, from, front);
      return;
    }
    const outline = transformOutline(loop, ([x, y]) => [faceFront + overhang + x, reference + y]);
    const { minX, maxX, minY, maxY } = outlineBounds(outline);
    pieces.push({
      piece, z: minY, height: maxY - minY,
      back: minX, front: maxX, outline,
    });
  };

  if (base.kind === 'toe_kick') {
    add('toe_kick', 0, base.height, back, faces - depths.toeKickSetback);
  } else if (base.kind === 'furniture_base') {
    addMolding('furniture_base', base.picked, base.height, 0, base.height, faces + base.proud,
      { from: faces, overhang: base.proud });
  }
  if (column?.regions) {
    pieces.push(...column.regions.map(({ id, z, height, back, front, x, width, outline }) => ({
      piece: 'box', idSuffix: `:${id}`, z, height, back, front, x, width,
      ...(outline ? { outline } : {}),
    })));
  } else {
    add('box', column ? column.box.z : run.z, column ? column.box.height : run.height, back, boxFront);
    if (!isAssembly(run)) addFaces(room, run, settings, add, boxFront, faces, column);
  }
  pieces.push(...bottomPartSections(run, { back, boxFront, faceFront: faces }, settings)
    .filter((piece) => piece.height > EPSILON && piece.front - piece.back > EPSILON));
  if (isCountertop(top.kind)) {
    const overhangs = topOverhangs(room, wall, run, settings);
    const core = faces + overhangs.front;
    const topBack = back - overhangs.back;
    const section = top.kind === 'wood' && woodTopSection(moldings.nosing, top.height, topBack - core);
    if (section) {
      const reference = boxTop + top.height;
      pieces.push({ piece: 'countertop', z: reference + section.minY, height: -section.minY,
        back: topBack, front: core + nosingProjection(moldings.nosing),
        outline: transformOutline(section.outline, ([x, y]) => [core + x, reference + y]),
      });
    } else add('countertop', boxTop, top.height, topBack, core);
  }
  const drawn = runMoldings(wall, run, profile, settings);
  if (drawn.topMold) {
    const height = drawn.crown && !moldings.topMold
      ? Math.min(profile.topMoldHeight, crownZ - boxTop)
      : profile.topMoldHeight;
    addMolding('top_mold', moldings.topMold, boxTop, boxTop, height,
      topFront + moldingPast(moldings, 'topMold', settings), { faceFront: topFront });
  }
  if (drawn.crown) addMolding('crown', moldings.crown,
    boxTop + profile.crownStackHeight, crownZ, profile.crownHeight,
    topFront + moldingPast(moldings, 'crown', settings),
    { faceFront: topFront, overhang: moldings.picked.topMold === 'none' ? 0 : moldings.overhang });
  return pieces;
}


/**
 * RS1: the faces as they really stand off the box. A face frame hangs its drop below the box; Euro doors
 * follow the run's edge reveals (1/8" below an upper, down over covered parts below the run, under a
 * stone or wood top) and stand off the box by the bumper. T runs keep the whole strip to the T's face.
 */
function addFaces(room, run, settings, add, boxFront, faces, column) {
  if (column && column.faces !== undefined) {
    if (column.faces) {
      const from = run._frame || runTFiller(run) ? boxFront : boxFront + (settings.bumperThickness ?? 0);
      add('faces', column.faces.z, column.faces.height, from, faces);
    }
    return;
  }
  const boxTop = run.z + run.height;
  if (run._frame) {
    const drop = run._frame.drop ?? 0;
    add('faces', run.z - drop, run.height + drop, boxFront, faces);
    return;
  }
  const { values } = cabinetReveals({
    style: resolveStyle(settings, room, run), cabinetTypeId: run.cabinetTypeId, run, settings,
  });
  const bottom = run.z + (values.bottom ?? 0);
  const top = boxTop - (values.top ?? 0);
  const from = runTFiller(run) ? boxFront : boxFront + (settings.bumperThickness ?? 0);
  add('faces', bottom, top - bottom, from, faces);
}
