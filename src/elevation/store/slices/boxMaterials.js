import { isPlainObject } from '@reduxjs/toolkit';
import { isBoxMaterialPick, isMelamine } from '../../model/boxMaterials.js';
import { allFinishGroups } from '../../model/finishGroups.js';
import { effectiveSettings } from '../../model/effectiveSettings.js';
import { gridLeaves } from '../../model/grid.js';
import { findMaterial } from '../../model/materials.js';
import { roomFor, roomIndexFor, runLocation, syncRoomAt } from './helpers.js';

function boxPick(settings, value, level) {
  if (!isPlainObject(value)) return null;
  if (Object.hasOwn(value, 'finishGroupId')) {
    const groups = level === 'project'
      ? allFinishGroups({ layerFinishGroups: settings.layerFinishGroups.filter((layer) => layer.level === 'project') })
      : allFinishGroups(settings);
    return isBoxMaterialPick(value) && groups.some((group) => group.id === value.finishGroupId) ? value : null;
  }
  const material = findMaterial(settings.materials, value.materialId);
  if (!material?.uses.box) return null;
  const pick = { ...value };
  if (Object.hasOwn(pick, 'finish')) {
    if (!isMelamine(material) && !material.needsFinish) delete pick.finish;
    else {
      if (typeof pick.finish !== 'string') return null;
      if (pick.finish.trim()) pick.finish = pick.finish.trim();
      else delete pick.finish;
    }
  }
  return isBoxMaterialPick(pick) ? pick : null;
}

export const boxMaterialReducers = {
  setLayerBoxMaterial(state, action) {
    const { level, pick: value } = action.payload ?? {};
    const layer = ['project', 'phase'].includes(level) ? state.layers?.[level] : null;
    if (!layer) return;
    const pick = value === null ? null : boxPick(effectiveSettings(state), value, level);
    if (value !== null && !pick) return;
    layer.values ??= {};
    if (pick === null) delete layer.values.boxMaterial;
    else layer.values.boxMaterial = pick;
    for (let index = 0; index < state.rooms.length; index += 1) syncRoomAt(state, index);
  },
  setBoxMaterialPick(state, action) {
    const { roomId, level, itemIds = [], pick: value } = action.payload ?? {};
    if (!['room', 'cabinet'].includes(level)) return;
    const room = roomFor(state, roomId);
    if (!room) return;
    const pick = value === null ? null : boxPick(effectiveSettings(state, room), value, level);
    if (value !== null && !pick) return;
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
      if (pick === null) delete target.boxMaterial;
      else target.boxMaterial = pick;
    }
    syncRoomAt(state, roomIndexFor(state, roomId));
  },
};
