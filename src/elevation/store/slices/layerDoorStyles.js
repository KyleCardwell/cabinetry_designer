import { current } from '@reduxjs/toolkit';
import { v4 as uuid } from 'uuid';
import { DOOR_STYLE_KEYS, isDoorStyle, teamDoorStyle } from '../../model/doorStyles.js';
import { newDoorStyle } from '../../model/doorStyleEdits.js';
import { syncRoomAt } from './helpers.js';

const layerFor = (state, level) => (['project', 'phase'].includes(level) ? state.layers?.[level] : null);

function visibleStyles(state, level) {
  return ['project', ...(level === 'phase' ? ['phase'] : [])]
    .flatMap((at) => state.layers?.[at]?.values?.doorStyles ?? []);
}

function syncRooms(state) {
  for (let index = 0; index < state.rooms.length; index += 1) syncRoomAt(state, index);
}

export const layerDoorStyleReducers = {
  addLayerDoorStyle: {
    reducer(state, action) {
      const { level, baseId, id } = action.payload ?? {};
      const layer = layerFor(state, level);
      if (!layer || typeof id !== 'string' || !id.trim() || ['default', 'sheet'].includes(id)
        || [...visibleStyles(state, 'phase'), ...state.rooms.flatMap((room) => room.doorStyles ?? [])]
          .some((style) => style.id === id)) return;
      const base = baseId == null || baseId === 'default'
        ? teamDoorStyle(current(state.settings))
        : visibleStyles(current(state), level).find((style) => style.id === baseId);
      if (!base) return;
      const styles = layer.values?.doorStyles ?? [];
      const next = newDoorStyle(styles, base, id);
      if (!isDoorStyle(next)) return;
      layer.values ??= {};
      layer.values.doorStyles = [...styles, next];
      syncRooms(state);
    },
    prepare(payload = {}) {
      return { payload: { ...payload, id: payload?.id ?? uuid() } };
    },
  },
  updateLayerDoorStyle(state, action) {
    const { level, styleId, style } = action.payload ?? {};
    const layer = layerFor(state, level);
    if (!layer) return;
    const styles = layer.values?.doorStyles ?? [];
    const styleIndex = styles.findIndex((entry) => entry.id === styleId);
    const next = { ...style, id: styleId };
    if (styleIndex === -1 || !isDoorStyle(next)
      || styles.some((entry, index) => index !== styleIndex && entry.label === next.label)) return;
    styles[styleIndex] = next;
    syncRooms(state);
  },
  deleteLayerDoorStyle(state, action) {
    const { level, styleId } = action.payload ?? {};
    const layer = layerFor(state, level);
    const styles = layer?.values?.doorStyles ?? [];
    if (!styles.some((style) => style.id === styleId)) return;
    layer.values.doorStyles = styles.filter((style) => style.id !== styleId);
    if (!layer.values.doorStyles.length) delete layer.values.doorStyles;
    for (const key of DOOR_STYLE_KEYS) {
      if (layer.values[key] === styleId) delete layer.values[key];
    }
    syncRooms(state);
  },
  setLayerDoorStylePick(state, action) {
    const { level, key, styleId } = action.payload ?? {};
    const layer = layerFor(state, level);
    if (!layer || !DOOR_STYLE_KEYS.includes(key)) return;
    if (styleId !== null && styleId !== 'default'
      && !(styleId === 'sheet' && key === 'panelStyleId')
      && !visibleStyles(state, level).some((style) => style.id === styleId)) return;
    layer.values ??= {};
    if (styleId === null) delete layer.values[key];
    else layer.values[key] = styleId;
    syncRooms(state);
  },
};
