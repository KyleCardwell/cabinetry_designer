import { expect, it } from 'vitest';
import { opening, room, run, wall } from '../../../test/builders.js';
import { handFixtureShapes } from '../../model/__tests__/handFixtureShapes.js';
import { pickStack } from '../../model/pick.js';
import { resolveWall } from '../../model/room.js';
import elevationReducer, { createInitialElevationState, setSelection } from '../../store/elevationSlice.js';
import { deleteSelectedWallItem } from './useElevationKeys.js';

it('selects wall items exclusively and deletes the selected item with either delete key (PL5.1)', () => {
  const shapes = handFixtureShapes();
  const shapeId = shapes.find(({ name }) => name === 'Toilet').id;
  let state = createInitialElevationState({
    settings: { shapes }, view: 'elevation', activeRoomId: 'room-1', activeWallId: 'wall-1',
    rooms: [room({ walls: [wall({
      x2: 120, runs: [run()], openings: [opening()],
      items: ['front', 'back'].map((side) => ({
        id: side, shapeId, from: 'left', x: 75, z: 0, gap: 1,
        ...(side === 'back' ? { wallSide: 'back' } : {}),
      })),
    })] })],
  });
  const others = {
    runId: 'run-1', pieceId: 'cabinet', openingId: 'door-1', soffitId: 'soffit', recessId: 'recess',
    endPanel: 'start', lineId: 'line', roomLineId: 'room-line',
    cornerOf: { wallId: 'wall-1', runId: 'run-1', side: 'left' },
  };
  const dispatch = (action) => { state = elevationReducer(state, action); };
  for (const [index, side] of ['front', 'back'].entries()) {
    const currentRoom = state.rooms[0];
    const storedWall = currentRoom.walls[0];
    const candidates = pickStack(currentRoom, resolveWall(currentRoom, storedWall, side), state.settings, { x: 75, z: 10 });
    const hit = candidates.find(({ kind }) => kind === 'item');
    expect(hit).toMatchObject({ label: 'Item: Toilet', selection: { itemId: side } });
    expect(candidates.filter(({ kind }) => kind === 'item')).toHaveLength(1);
    dispatch(setSelection({ ...others, ...hit.selection }));
    expect(state.selection).toMatchObject({ wallId: 'wall-1', itemId: side });
    expect(state.activeWallSide).toBe(side);
    for (const key of Object.keys(others)) expect(state.selection[key] ?? null).toBeNull();
    for (const [key, value] of Object.entries(others)) {
      dispatch(setSelection({ [key]: value }));
      expect(state.selection.itemId ?? null).toBeNull();
      dispatch(setSelection(hit.selection));
    }
    let prevented = false;
    expect(deleteSelectedWallItem({
      key: index === 0 ? 'Delete' : 'Backspace', preventDefault: () => { prevented = true; },
    }, state.selection, storedWall, dispatch)).toBe(true);
    expect(prevented).toBe(true);
    expect(state.rooms[0].walls[0].items?.some(({ id }) => id === side) ?? false).toBe(false);
    expect(state.selection.itemId ?? null).toBeNull();
  }
});
