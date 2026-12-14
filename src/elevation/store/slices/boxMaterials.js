import { isBoxMaterialPick, isMelamine } from '../../model/boxMaterials.js';
import { effectiveSettings } from '../../model/effectiveSettings.js';
import { gridLeaves } from '../../model/grid.js';
import { findMaterial } from '../../model/materials.js';
import { roomFor, roomIndexFor, runLocation, syncRoomAt } from './helpers.js';

function materialPick(settings, materialId, color) {
  if (typeof materialId !== 'string') return null;
  const material = findMaterial(settings.materials, materialId);
  if (!material?.uses.box) return null;
  const pick = { materialId };
  if (isMelamine(material) && color !== undefined) {
    if (typeof color !== 'string') return null;
    if (color.trim()) pick.color = color.trim();
  }
  return isBoxMaterialPick(pick) ? pick : null;
}

export const boxMaterialReducers = {
  setLayerBoxMaterial(state, action) {
    const { level, materialId, color } = action.payload ?? {};
    const layer = ['project', 'phase'].includes(level) ? state.layers?.[level] : null;
    if (!layer) return;
    const pick = materialId === null ? null : materialPick(effectiveSettings(state), materialId, color);
    if (materialId !== null && !pick) return;
    layer.values ??= {};
    if (materialId === null) delete layer.values.boxMaterial;
    else layer.values.boxMaterial = pick;
    for (let index = 0; index < state.rooms.length; index += 1) syncRoomAt(state, index);
  },
  setBoxMaterialPick(state, action) {
    const { roomId, level, itemIds = [], materialId, color } = action.payload ?? {};
    if (!['room', 'cabinet'].includes(level)) return;
    const room = roomFor(state, roomId);
    if (!room) return;
    const pick = materialId === null ? null : materialPick(effectiveSettings(state, room), materialId, color);
    if (materialId !== null && !pick) return;
    let targets;
    if (level === 'room') targets = [room];
    else {
      if (!Array.isArray(itemIds)) return;
      const run = runLocation(state, action.payload)?.run;
      if (!run) return;
      targets = (run.grid ? gridLeaves(run.grid) : [])
        .filter((item) => item.kind === 'cabinet' && itemIds.includes(item.id));
    }
    if (!targets.length) return;
    for (const target of targets) {
      if (materialId === null) delete target.boxMaterial;
      else target.boxMaterial = pick;
    }
    syncRoomAt(state, roomIndexFor(state, roomId));
  },
};
