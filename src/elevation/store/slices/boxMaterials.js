import { isInteriorMaterial, isMelamine } from '../../model/boxMaterials.js';
import { allFinishGroups } from '../../model/finishGroups.js';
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
  return isInteriorMaterial({ kind: 'material', ...pick }) ? pick : null;
}

export const boxMaterialReducers = {
  setCabinetInteriorMaterial(state, action) {
    const { roomId, itemIds = [], value } = action.payload ?? {};
    const room = roomFor(state, roomId);
    if (!room || !Array.isArray(itemIds)) return;
    let pick = value;
    if (value !== null) {
      const settings = effectiveSettings(state, room);
      if (value?.kind === 'material') {
        const material = findMaterial(settings.materials, value.materialId);
        if (!material || !(material.uses.box || material.uses.face)) return;
        pick = { ...value };
        if (!isMelamine(material)) delete pick.color;
        else if (Object.hasOwn(pick, 'color')) {
          if (typeof pick.color !== 'string') return;
          if (pick.color.trim()) pick.color = pick.color.trim();
          else delete pick.color;
        }
      }
      if (!isInteriorMaterial(pick)) return;
      if (pick.kind === 'finished' && pick.finishGroupId !== undefined
        && !allFinishGroups(settings).some((group) => group.id === pick.finishGroupId)) return;
    }
    const run = runLocation(state, action.payload)?.run;
    if (!run) return;
    const targets = (run.grid ? gridLeaves(run.grid) : [])
      .filter((item) => item.kind === 'cabinet' && itemIds.includes(item.id));
    if (!targets.length) return;
    for (const target of targets) {
      if (pick === null) delete target.interiorMaterial;
      else target.interiorMaterial = pick;
    }
    syncRoomAt(state, roomIndexFor(state, roomId));
  },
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
