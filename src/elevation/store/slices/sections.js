import { v4 as uuid } from 'uuid';
import { wallLength } from '../../model/geometry.js';
import { setLineFrom } from '../../model/layoutLines.js';
import { findSection, isSection, sectionCellAt } from '../../model/sections.js';
import { roomIndexFor, settingsFor, syncRoomAt, wallLocation } from './helpers.js';

export const sectionReducers = {
  addSection: {
    reducer(state, action) {
      const { id, wallSide, from, value, look = 'left', cell } = action.payload;
      const location = wallLocation(state, action.payload);
      if (!location || findSection(location.room, id)
        || (wallSide !== undefined && wallSide !== 'front' && wallSide !== 'back')) return;
      const section = {
        id, wallId: location.wall.id, ...(wallSide === 'back' ? { wallSide } : {}),
        from, value, look, ...(cell ? { cell: { ...cell } } : {}),
      };
      if (!isSection(section) || (section.cell
        && sectionCellAt(location.room, section, section.cell, settingsFor(state, location.room)) === null)) return;
      location.room.sections = [...(location.room.sections ?? []), section];
      syncRoomAt(state, location.roomIndex);
    },
    prepare(payload = {}) {
      return { payload: { ...payload, id: uuid() } };
    },
  },

  updateSection(state, action) {
    const { sectionId, from, value, look, cell, beyond } = action.payload;
    const roomIndex = roomIndexFor(state, action.payload.roomId);
    const room = state.rooms[roomIndex];
    const stored = findSection(room, sectionId);
    if (!stored || [from, value, look, cell, beyond].every((change) => change === undefined)) return;
    const wall = room.walls.find((candidate) => candidate.id === stored.wallId);
    if (!wall) return;
    let section = { ...stored };
    if (from !== undefined) {
      section = setLineFrom(section, from, wallLength(wall));
      if (section.from !== from) return;
    }
    if (value !== undefined) section.value = value;
    if (look !== undefined) section.look = look;
    if (beyond === true) delete section.beyond;
    else if (beyond !== undefined) section.beyond = beyond;
    if (cell === null) delete section.cell;
    else if (cell !== undefined) section.cell = { ...cell };
    const changedTarget = cell && (!stored.cell || ['runId', 'itemId', 'at']
      .some((key) => cell[key] !== stored.cell[key]));
    if (section.cell && (changedTarget || value !== undefined)) {
      const offset = sectionCellAt(room, section, section.cell, settingsFor(state, room));
      if (offset === null) return;
      section.cell = { ...section.cell, offset };
    }
    if (!isSection(section)) return;
    room.sections[room.sections.findIndex((candidate) => candidate.id === sectionId)] = section;
    syncRoomAt(state, roomIndex);
  },

  deleteSection(state, action) {
    const roomIndex = roomIndexFor(state, action.payload.roomId);
    const room = state.rooms[roomIndex];
    if (!findSection(room, action.payload.sectionId)) return;
    room.sections = room.sections.filter((section) => section.id !== action.payload.sectionId);
    if (!room.sections.length) delete room.sections;
    syncRoomAt(state, roomIndex);
  },
};
