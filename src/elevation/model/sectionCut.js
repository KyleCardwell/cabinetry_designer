import { BACK_DADO_DEPTH, BACK_PANEL_THICKNESS, DADO_BACK_SETBACK, DEFAULT_SETTINGS, STRETCHER_DEPTH } from './constants.js';
import { frontDepth, runBackOffset, runFaceThickness } from './corners.js';
import { sheetThickness } from './doorStyles.js';
import { frameMembers, regionOpenings } from './frames.js';
import { resolveShape } from './libraryShapes.js';
import { resolveWall } from './room.js';
import { runScene } from './runScene.js';
import { wallInteriorData } from './shelves.js';
import { runTFiller } from './styles.js';
import { isShelvesOnlyRun } from './wallEndPanels.js';

const EPSILON = 1e-6;
// Match sectionDrawing: a seam belongs to the material in the direction of the look.
const cuts = (s, x, width, right) => right
  ? s >= x - EPSILON && s < x + width - EPSILON
  : s > x + EPSILON && s <= x + width + EPSILON;

/** A back-panel groove in the bottom's top face or the top's underside. */
function dadoOutline(part, z, height, back, front, from) {
  const end = z + height;
  const to = from + BACK_PANEL_THICKNESS;
  const points = part === 'bottom'
    ? [[back, z], [front, z], [front, end], [to, end], [to, end - BACK_DADO_DEPTH],
      [from, end - BACK_DADO_DEPTH], [from, end], [back, end]]
    : [[back, z], [from, z], [from, z + BACK_DADO_DEPTH], [to, z + BACK_DADO_DEPTH],
      [to, z], [front, z], [front, end], [back, end]];
  return points.map(([depth, z]) => [depth, z, 0]);
}

/** Real cabinet material at a wall-coordinate cut, in runSections' wall-face depths.
 * Null asks the caller to keep the solid column for the exceptions in EV7 rule 8.
 */
export function cutCabinetPieces(room, wall, face, run, cabinetIds, s, right, settings) {
  if (isShelvesOnlyRun(run)) return null;
  const scene = runScene(room, resolveWall(room, wall, face), run, settings);
  const ids = new Set(cabinetIds);
  const cabinets = scene.cells.pieces.filter(({ id, kind, x, width }) => ids.has(id)
    && kind === 'cabinet' && cuts(s, x, width, right));
  if (cabinets.length !== ids.size) return null;
  if (cabinets.some(({ id, columnId }) => scene.faceLayouts.get(id)?.corner
    || scene.blind.entries.some(({ pieceId }) => pieceId === id || pieceId === columnId)
    || run._frame && !scene.frames.regions.some((region) => region.cabinetIds.includes(id)))) return null;

  const data = wallInteriorData(room, wall, face, settings);
  const pieces = [];
  const add = (piece, kind, z, height, back, front, { outline, beyond, accessory } = {}) => {
    if (height > EPSILON && front - back > EPSILON) {
      pieces.push({ piece, kind, z, height, back, front,
        ...(outline ? { outline } : {}), ...(beyond ? { beyond } : {}),
        ...(accessory ? { accessory } : {}) });
    }
  };
  const back = runBackOffset(run);
  const boxFront = back + run.depth;
  const faceFront = frontDepth(run, settings);
  const t = sheetThickness(settings);
  const at = ({ x, width }) => cuts(s, x, width, right);
  const addBox = (piece, box, section, front) => {
    if (!(box.height > EPSILON && box.depth > EPSILON)) return;
    const cut = at(box);
    const beyond = !cut && at(section) && (right ? s < box.x : s > box.x + box.width);
    if (cut || beyond) add(piece, 'profile', box.z, box.height, front - box.depth, front, { beyond });
  };
  for (const { id } of cabinets) {
    const interior = data.interiors.get(id);
    const { box, construction, rect } = interior;
    const boxBack = back + (construction.back === 'applied' ? BACK_PANEL_THICKNESS : 0);
    const atBack = at({ x: box.x + rect.x, width: rect.width });
    const dado = construction.back === 'dado' && atBack;
    const backFrom = back + (construction.back === 'dado' ? DADO_BACK_SETBACK : 0);
    let cutsSide = false;
    for (const line of interior.partLines) {
      const { part, x, z, width, height } = line;
      if (part === 'left' || part === 'right') {
        if (at({ x: x - (part === 'left' ? t : 0), width: t })) {
          cutsSide = true;
          add('side', 'profile', z, height, boxBack, boxFront);
        }
      } else if ((part === 'top' || part === 'bottom') && at({ x, width })) {
        const bottom = part === 'bottom' ? z - t : z;
        const outline = (front) => dado ? dadoOutline(part, bottom, t, boxBack, front, backFrom) : undefined;
        if (construction[part] === 'spreaders') {
          add('spreader', 'profile', bottom, t, boxFront - STRETCHER_DEPTH, boxFront);
          add('spreader', 'profile', bottom, t, boxBack, boxBack + STRETCHER_DEPTH,
            { outline: outline(boxBack + STRETCHER_DEPTH) });
        } else add(part, 'profile', bottom, t, boxBack, boxFront, { outline: outline(boxFront) });
      }
    }
    const deckRaise = construction.bottom === 'overlay' ? 0 : box.deckZ ?? 0;
    if (!cutsSide && construction[right ? 'right' : 'left']) {
      add('side_beyond', 'profile', box.z, deckRaise, boxBack, boxFront, { beyond: true });
    }
    if (construction.back === 'applied' && at(box)) {
      add('back', 'profile', box.z, box.height, back, back + BACK_PANEL_THICKNESS);
    } else if (['dado', 'inset'].includes(construction.back) && atBack) {
      const bottomDado = dado && construction.bottom !== 'none' ? BACK_DADO_DEPTH : 0;
      const topDado = dado && construction.top !== 'none' ? BACK_DADO_DEPTH : 0;
      add('back', 'profile', box.z + rect.z - bottomDado, rect.height + bottomDado + topDado, backFrom,
        backFrom + (construction.back === 'dado' ? BACK_PANEL_THICKNESS : t));
    }
    for (const divider of interior.dividers) {
      if (divider.kind === 'zone') continue;
      const piece = divider.kind.replace('double_', '');
      const count = divider.kind.startsWith('double_') ? 2 : 1;
      for (let i = 0; i < count; i += 1) {
        const partition = piece === 'partition';
        const width = divider.width / (partition ? count : 1);
        const height = divider.height / (partition ? 1 : count);
        if (at({ x: divider.x + (partition ? i * width : 0), width })) {
          add(piece, 'profile', divider.z + (partition ? 0 : i * height), height,
            boxFront - divider.depth, boxFront);
        }
      }
    }
    for (const section of interior.sections) {
      for (const item of data.accessories.get(id)?.get(section.path)?.items ?? []) {
        const { size, depth, copies } = item;
        for (const { drawing, rect } of copies) {
          const bounds = drawing?.bounds ?? rect;
          if (!bounds) continue;
          const cut = at(bounds);
          const beyond = !cut && at(section) && (right ? s < bounds.x : s > bounds.x + bounds.width);
          if (!cut && !beyond) continue;
          const shape = drawing && resolveShape(settings.shapes.find(({ id }) => id === drawing.shapeId),
            { w: size.width, h: size.height, d: size.depth }).shape;
          const front = boxFront - depth;
          add('accessory', 'accessory', bounds.z, bounds.height,
            front - (shape ? shape.box.d : size.depth ?? section.depth), front,
            { beyond, accessory: shape ? { shape, mirror: drawing.mirror } : undefined });
        }
      }
      const shelf = data.shelves.get(id)?.get(section.path);
      if (!shelf || !at({ x: section.x + (section.width - shelf.width) / 2, width: shelf.width })) continue;
      const front = boxFront - (settings.shelfSetback ?? DEFAULT_SETTINGS.shelfSetback);
      const boardFront = front - (shelf.nosing?.thickness ?? 0);
      for (const z of shelf.positions) {
        const top = z + (shelf.nosing?.height ?? shelf.thickness);
        add('shelf', 'shelf', top - shelf.thickness, shelf.thickness, front - shelf.depth, boardFront);
        if (shelf.nosing) add('nosing', 'shelf', z, shelf.nosing.height, boardFront, front);
      }
    }
    const faceBack = run._frame ? faceFront - runFaceThickness(run, settings)
      : runTFiller(run) ? boxFront : boxFront + (settings.bumperThickness ?? 0);
    const faces = scene.faceLayouts.get(id)?.faces ?? [];
    for (const box of data.boxes.get(id)?.boxes ?? []) {
      if (faces.some((face) => face.path === box.path)) addBox('drawer_box', box, box.space, faceBack);
    }
    for (const { rollouts } of data.rollouts.get(id)?.values() ?? []) {
      for (const rollout of rollouts) {
        addBox('rollout', rollout, rollout.column, boxFront - (rollout.setback ?? 0));
      }
    }
    for (const face of faces) {
      if (face.type !== 'open' && at(face)) add('face', 'face', face.z, face.height, faceBack, faceFront);
    }
  }
  for (const region of scene.frames.regions.filter((region) => region.cabinetIds.some((id) => ids.has(id)))) {
    for (const member of frameMembers(region, regionOpenings(region, scene.faceLayouts)) ?? []) {
      if (at(member)) add(member.kind, 'frame', member.z, member.height, boxFront, faceFront);
    }
  }
  return pieces;
}
