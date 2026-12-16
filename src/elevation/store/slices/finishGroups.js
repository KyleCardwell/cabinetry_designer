import { isPlainObject } from '@reduxjs/toolkit';
import { v4 as uuid } from 'uuid';
import { allFinishGroups, isFinishGroupList, newFinishGroup } from '../../model/finishGroups.js';
import { effectiveSettings } from '../../model/effectiveSettings.js';
import { gridLeaves } from '../../model/grid.js';
import { roomFor, roomIndexFor, runLocation, syncRoomAt } from './helpers.js';

const layerFor = (state, level) => (['project', 'phase'].includes(level) ? state.layers?.[level] : null);

function visibleGroups(state, level) {
  return ['project', ...(level === 'phase' ? ['phase'] : [])]
    .flatMap((at) => state.layers?.[at]?.values?.finishGroups ?? []);
}

function syncRooms(state) {
  for (let index = 0; index < state.rooms.length; index += 1) syncRoomAt(state, index);
}

const isChoice = (state, room, id) => id === null
  || allFinishGroups(effectiveSettings(state, room)).some((group) => group.id === id);

export const finishGroupReducers = {
  addLayerFinishGroup: {
    reducer(state, action) {
      const { level, baseId, id } = action.payload ?? {};
      const layer = layerFor(state, level);
      if (!layer || visibleGroups(state, 'phase').some((group) => group.id === id)) return;
      const base = baseId == null ? null : visibleGroups(state, level).find((group) => group.id === baseId);
      if (baseId != null && !base) return;
      const groups = layer.values?.finishGroups ?? [];
      const next = [...groups, newFinishGroup(groups, base, id)];
      if (!isFinishGroupList(next)) return;
      layer.values ??= {};
      layer.values.finishGroups = next;
      syncRooms(state);
    },
    prepare(payload = {}) {
      return { payload: { ...payload, id: payload?.id ?? uuid() } };
    },
  },
  updateLayerFinishGroup(state, action) {
    const { level, groupId, group } = action.payload ?? {};
    const layer = layerFor(state, level);
    if (!layer || !isPlainObject(group)) return;
    const groups = layer.values?.finishGroups ?? [];
    const index = groups.findIndex((entry) => entry.id === groupId);
    if (index === -1) return;
    const next = { ...group, id: groupId };
    for (const key of ['finish', 'edgeband']) {
      if (typeof next[key] === 'string') next[key] = next[key].trim();
    }
    if (next.edgeband === '') next.edgeband = null;
    const list = groups.map((entry, at) => at === index ? next : entry);
    if (!isFinishGroupList(list)) return;
    layer.values.finishGroups = list;
    syncRooms(state);
  },
  deleteLayerFinishGroup(state, action) {
    const { level, groupId } = action.payload ?? {};
    const layer = layerFor(state, level);
    const groups = layer?.values?.finishGroups ?? [];
    if (!groups.some((group) => group.id === groupId)) return;
    layer.values.finishGroups = groups.filter((group) => group.id !== groupId);
    if (!layer.values.finishGroups.length) delete layer.values.finishGroups;
    // A project group can also be the open phase's default, for finishes or boxes.
    for (const { values } of [layer, ...(level === 'project' && state.layers.phase ? [state.layers.phase] : [])]) {
      if (values?.finishGroupId === groupId) delete values.finishGroupId;
      if (values?.boxMaterial?.finishGroupId === groupId) delete values.boxMaterial;
    }
    syncRooms(state);
  },
  setLayerFinishGroupPick(state, action) {
    const { level, groupId } = action.payload ?? {};
    const layer = layerFor(state, level);
    if (!layer || (groupId !== null && !visibleGroups(state, level).some((group) => group.id === groupId))) return;
    layer.values ??= {};
    if (groupId === null) delete layer.values.finishGroupId;
    else layer.values.finishGroupId = groupId;
    syncRooms(state);
  },
  setFinishGroupPick(state, action) {
    const { roomId, level, itemIds = [], groupId } = action.payload ?? {};
    const room = roomFor(state, roomId);
    if (!room || !isChoice(state, room, groupId)) return;
    let targets;
    if (level === 'room') targets = [room];
    else if (level === 'run' || level === 'cabinet') {
      const run = runLocation(state, action.payload)?.run;
      if (!run || (level === 'cabinet' && !Array.isArray(itemIds))) return;
      targets = level === 'run' ? [run] : (run.grid ? gridLeaves(run.grid) : [])
        .filter((item) => item.kind === 'cabinet' && itemIds.includes(item.id));
    } else return;
    if (!targets.length) return;
    for (const target of targets) {
      if (groupId === null) delete target.finishGroupId;
      else target.finishGroupId = groupId;
    }
    syncRoomAt(state, roomIndexFor(state, roomId));
  },
  setPartFinishGroup(state, action) {
    const { roomId, key, groupId } = action.payload ?? {};
    const room = roomFor(state, roomId);
    if (!room || typeof key !== 'string' || key === '' || !isChoice(state, room, groupId)) return;
    if (room.walls.some((wall) => wall.runs.some((run) => run.grid
      && gridLeaves(run.grid).some((item) => item.kind === 'cabinet' && item.id === key)))) return;
    const entry = Object.hasOwn(room.reportParts ?? {}, key) ? { ...room.reportParts[key] } : {};
    if (groupId === null) delete entry.finishGroupId;
    else entry.finishGroupId = groupId;
    if (Object.keys(entry).length) room.reportParts = { ...room.reportParts, [key]: entry };
    else if (room.reportParts) delete room.reportParts[key];
  },
};
