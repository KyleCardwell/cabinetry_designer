import { expect, it } from 'vitest';
import { room, wall } from '../../../test/builders.js';
import { DEFAULT_SETTINGS } from '../../model/constants.js';
import { resolveWall } from '../../model/room.js';
import { wallToScreen } from '../../canvas/transform.js';
import elevationReducer, { createInitialElevationState, setItemTool } from '../../store/elevationSlice.js';
import { placeWallItemAtPointer } from './useStageClick.js';

it.each([{ length: 120, openingSnap: 0.5, clickX: 37.3, snappedX: 37.5 }])(
  'places snapped floor items on either face, stays armed and ignores clicks outside the face (PL5.1)',
  ({ length, openingSnap, clickX, snappedX }) => {
    let state = createInitialElevationState({
      settings: { ...DEFAULT_SETTINGS, openingSnap, shapes: [{ id: 's1', kind: 'fixture', name: 'Toilet' }] },
      rooms: [room({ walls: [wall({ x1: 0, y1: 0, x2: length, y2: 0 })] })],
      activeRoomId: 'room-1', activeWallId: 'wall-1', view: 'elevation',
    });
    state = elevationReducer(state, setItemTool({ shapeId: 's1' }));
    const dispatch = (action) => { state = elevationReducer(state, action); };
    const transform = { scale: 8, offsetX: 20, offsetY: 30, wallHeight: 96 };
    for (const side of ['front', 'back']) {
      const currentRoom = state.rooms[0];
      const face = resolveWall(currentRoom, currentRoom.walls[0], side);
      const placeAt = (x) => placeWallItemAtPointer({
        room: currentRoom, wall: face, settings: state.settings, shapeId: state.itemShapeId,
        pointer: wallToScreen({ x, z: 42 }, transform), transform, dispatch,
        showMessage: (message) => { throw new Error(message); },
      });
      placeAt(clickX);
      expect(state.rooms[0].walls[0].items.at(-1)).toEqual({
        id: expect.any(String), shapeId: 's1', from: 'left', x: snappedX, z: 0, gap: 1,
        ...(side === 'back' ? { wallSide: 'back' } : {}),
      });
      expect(state.tool).toBe('item');
      expect(state.selection).toMatchObject({ wallId: 'wall-1', itemId: state.rooms[0].walls[0].items.at(-1).id });
      const before = state;
      for (const x of [-0.1, length + 0.1]) placeAt(x);
      expect(state).toBe(before);
    }
    expect(state.rooms[0].walls[0].items).toHaveLength(2);
  },
);
