import { v4 as uuid } from 'uuid';
import { syncRoom } from '../../model/room.js';
import { roundTo } from '../../model/units.js';
import { allowedAt, registryEntry } from '../../model/settingsRegistry.js';
import { cleanOverrides, withOverride } from '../../model/settingsResolve.js';
import { NULL_PROFILE_PICKS, VERIFY_KEYS } from '../../model/profile.js';
import { MAIN_CROWN_LINE, roomCrownLines } from '../../model/crownLines.js';
import {
  createRoom,
  roomIndexFor,
  syncRoomAt,
  settingsFor,
  activateRoom,
} from './helpers.js';

export const roomReducers = {
    addRoom: {
      reducer(state, action) {
        const room = createRoom(action.payload.name, state.settings, action.payload.id);
        state.rooms.push(syncRoom(room, state.settings));
        activateRoom(state, room);
      },
      prepare(payload = {}) {
        return { payload: { id: uuid(), name: payload.name ?? 'Room 1' } };
      },
    },
    renameRoom(state, action) {
      const roomIndex = roomIndexFor(state, action.payload.roomId ?? action.payload.id);
      if (roomIndex === -1) return;
      state.rooms[roomIndex].name = action.payload.name;
      syncRoomAt(state, roomIndex);
    },
    deleteRoom(state, action) {
      const roomId = action.payload.roomId ?? action.payload;
      const index = state.rooms.findIndex((room) => room.id === roomId);
      if (index === -1) return;
      state.rooms.splice(index, 1);
      if (state.activeRoomId === roomId) {
        const nextRoom = state.rooms[0] ?? null;
        activateRoom(state, nextRoom);
      }
    },
    setActiveRoom(state, action) {
      const roomId = action.payload.roomId ?? action.payload;
      const room = state.rooms.find((candidate) => candidate.id === roomId);
      if (!room) return;
      activateRoom(state, room);
    },
    setRoomSetting(state, action) {
      const { roomId, key, value } = action.payload;
      const roomIndex = roomIndexFor(state, roomId);
      const entry = registryEntry(key);
      if (roomIndex === -1 || !entry || entry.managedBy || !allowedAt(key, 'room')) return;
      if (value !== null && value !== undefined
        && Object.keys(cleanOverrides(withOverride({}, key, value), 'room')).length === 0) return;
      const room = state.rooms[roomIndex];
      const overrides = withOverride(room.settingsOverrides, key, value);
      if (Object.keys(overrides).length) room.settingsOverrides = overrides;
      else delete room.settingsOverrides;
      syncRoomAt(state, roomIndex);
    },
    updateRoomProfile(state, action) {
      const roomIndex = roomIndexFor(state, action.payload.roomId);
      if (roomIndex === -1) return;
      const changes = action.payload.changes ?? action.payload.profile ?? {
        [action.payload.key]: action.payload.value,
      };
      for (const [key, value] of Object.entries(changes)) {
        // Profile picks use null for explicit Plain/None/Square; undefined inherits.
        const profilePicker = ['topMoldProfileId', 'crownProfileId', ...NULL_PROFILE_PICKS].includes(key);
        if (value === undefined || (value === null && !profilePicker)
          || (Object.values(VERIFY_KEYS).includes(key) && value !== true)) delete state.rooms[roomIndex].profile[key];
        else state.rooms[roomIndex].profile[key] = value;
      }
      for (const [pick, flag] of Object.entries(VERIFY_KEYS)) {
        if (Object.hasOwn(changes, pick) && changes[pick] === undefined) delete state.rooms[roomIndex].profile[flag];
      }
      syncRoomAt(state, roomIndex);
    },
    setRoomTFiller(state, action) {
      const { roomId, value } = action.payload;
      const roomIndex = roomIndexFor(state, roomId);
      if (roomIndex === -1 || (value !== null && !['none', 'seams', 'all'].includes(value))) return;
      if (value === null) delete state.rooms[roomIndex].tFiller;
      else state.rooms[roomIndex].tFiller = value;
      syncRoomAt(state, roomIndex);
    },
    addCrownLine: {
      reducer(state, action) {
        const { roomId, id, height } = action.payload;
        const roomIndex = roomIndexFor(state, roomId);
        if (roomIndex === -1 || typeof id !== 'string' || !id.trim() || id === MAIN_CROWN_LINE) return;
        const room = state.rooms[roomIndex];
        if (room.crownLines?.some((line) => line.id === id)) return;
        const value = height === undefined ? roomCrownLines(room, settingsFor(state, room))[0].height : height;
        if (!Number.isFinite(value) || value <= 0) return;
        room.crownLines ??= [];
        room.crownLines.push({ id, height: value });
        syncRoomAt(state, roomIndex);
      },
      prepare(payload = {}) {
        return { payload: { ...payload, id: payload.id ?? uuid() } };
      },
    },
    updateCrownLine(state, action) {
      const { roomId, lineId, height } = action.payload;
      const roomIndex = roomIndexFor(state, roomId);
      if (roomIndex === -1 || !Number.isFinite(height) || height <= 0) return;
      const line = state.rooms[roomIndex].crownLines?.find((line) => line.id === lineId);
      if (!line) return;
      line.height = height;
      syncRoomAt(state, roomIndex);
    },
    deleteCrownLine(state, action) {
      const { roomId, lineId } = action.payload;
      const roomIndex = roomIndexFor(state, roomId);
      if (roomIndex === -1) return;
      const room = state.rooms[roomIndex];
      const lineIndex = room.crownLines?.findIndex((line) => line.id === lineId) ?? -1;
      if (lineIndex === -1) return;
      room.crownLines.splice(lineIndex, 1);
      for (const wall of room.walls) {
        if (wall.crownLineId === lineId) delete wall.crownLineId;
        for (const run of wall.runs) {
          if (run.crownLineId === lineId) delete run.crownLineId;
        }
      }
      syncRoomAt(state, roomIndex);
    },
    useAutoHeightsForRoom(state, action) {
      const roomIndex = roomIndexFor(state, action.payload.roomId ?? action.payload);
      if (roomIndex === -1) return;
      for (const wall of state.rooms[roomIndex].walls) {
        for (const run of wall.runs) run.heightMode = 'auto';
      }
      syncRoomAt(state, roomIndex);
    },
    setRoomPartNumberStart(state, action) {
      const roomIndex = roomIndexFor(state, action.payload.roomId);
      if (roomIndex === -1) return;
      const value = action.payload.value ?? action.payload.start;
      state.rooms[roomIndex].partNumberStart = Number.isInteger(value) && value > 0 ? value : 1;
    },
    setPartNumberOverride(state, action) {
      const roomIndex = roomIndexFor(state, action.payload.roomId);
      const { key } = action.payload;
      if (roomIndex === -1 || typeof key !== 'string' || key === '') return;
      const room = state.rooms[roomIndex];
      room.partNumberOverrides ??= {};
      const number = action.payload.number ?? action.payload.value ?? null;
      if (number === null) delete room.partNumberOverrides[key];
      else if (Number.isInteger(number) && number > 0) room.partNumberOverrides[key] = number;
    },
    setReportPartField(state, action) {
      const { roomId, key, field, value } = action.payload;
      const roomIndex = roomIndexFor(state, roomId);
      const limits = { name: 60, note: 200, banding: 40 };
      if (roomIndex === -1 || typeof key !== 'string' || key === ''
        || !['name', 'note', 'vendorId', 'frontVendorId', 'banding', 'shelfFold'].includes(field)) return;
      let nextValue;
      if (field === 'shelfFold') {
        if (value !== 'l' && value !== null) return;
        nextValue = value === 'l' ? value : undefined;
      } else if (field === 'vendorId' || field === 'frontVendorId') {
        if (value === null || value === '') nextValue = undefined;
        else {
          if (typeof value !== 'string' || (value !== 'shop'
            && !state.settings.vendors.some((vendor) => vendor.id === value))) return;
          nextValue = value;
        }
      } else if (value === null || value === false) nextValue = undefined;
      else {
        if (typeof value !== 'string') return;
        nextValue = value.trim().slice(0, limits[field]).trim() || undefined;
      }
      const room = state.rooms[roomIndex];
      const entry = Object.hasOwn(room.reportParts ?? {}, key) ? { ...room.reportParts[key] } : {};
      if (nextValue === undefined) delete entry[field];
      else entry[field] = nextValue;
      if (Object.keys(entry).length) room.reportParts = { ...room.reportParts, [key]: entry };
      else if (room.reportParts) delete room.reportParts[key];
    },
    setRoomReportNote(state, action) {
      const { roomId, value } = action.payload;
      const roomIndex = roomIndexFor(state, roomId);
      if (roomIndex === -1) return;
      if (value === null || value === false) state.rooms[roomIndex].reportNote = '';
      else if (typeof value === 'string') state.rooms[roomIndex].reportNote = value.trim().slice(0, 400).trim();
    },
    centerRoomOnOrigin(state, action) {
      const roomId = action.payload?.roomId ?? action.payload ?? state.activeRoomId;
      const roomIndex = roomIndexFor(state, roomId);
      if (roomIndex === -1) return;
      const room = state.rooms[roomIndex];
      if (room.walls.length === 0) return;
      const xs = room.walls.flatMap((wall) => [wall.x1, wall.x2]);
      const ys = room.walls.flatMap((wall) => [wall.y1, wall.y2]);
      const dx = roundTo(-(Math.min(...xs) + Math.max(...xs)) / 2, state.prefs.planGrid);
      const dy = roundTo(-(Math.min(...ys) + Math.max(...ys)) / 2, state.prefs.planGrid);
      if (dx === 0 && dy === 0) return;
      for (const wall of room.walls) {
        wall.x1 += dx;
        wall.y1 += dy;
        wall.x2 += dx;
        wall.y2 += dy;
      }
      syncRoomAt(state, roomIndex);
    },
};
