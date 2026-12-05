import { describe, expect, it } from 'vitest';
import { room, run, wall } from '../../../test/builders.js';
import { CABINET_TYPE_IDS } from '../../model/constants.js';
import { roomCrownLines } from '../../model/crownLines.js';
import elevationReducer, {
  addCrownLine,
  createInitialElevationState,
  deleteCrownLine,
  setRunCrownLine,
  setWallCrownLine,
  updateCrownLine,
} from '../elevationSlice.js';

const lines = [{ id: 'L2', height: 102 }, { id: 'L3', height: 108 }];
const runBase = { wallId: 'wall-1', runId: 'run-1' };

describe('crown line reducers', () => {
  it.each([
    { label: 'adds a crown line to an empty list', edit: addCrownLine({ roomId: 'room-1', height: 102 }), empty: true },
    { label: 'deletes a line and clears its wall and run picks', edit: deleteCrownLine({ lineId: 'L2' }) },
    { label: 'refuses an unknown run crown line', edit: setRunCrownLine({ ...runBase, lineId: 'L9' }) },
    { label: 'resizes a tall run after its crown line changes', edit: updateCrownLine({ lineId: 'L2', height: 104 }) },
  ])('$label (ML2)', ({ edit, empty }) => {
    const subject = room({
      profile: { crownTop: 100 },
      ...(empty ? {} : { crownLines: lines }),
      walls: [wall({
        profile: { wallHeight: 120 },
        runs: [
          run({ cabinetTypeId: CABINET_TYPE_IDS.TALL, heightMode: 'auto', width: 60 }),
          run({ id: 'run-2', cabinetTypeId: CABINET_TYPE_IDS.UPPER, heightMode: 'auto', x: 60, width: 60 }),
        ],
      })],
    });
    let state = { ...createInitialElevationState(null), rooms: [subject], activeRoomId: subject.id };
    if (!empty) {
      state = elevationReducer(state, setWallCrownLine({ roomId: subject.id, wallId: 'wall-1', lineId: 'L2' }));
      for (const runId of ['run-1', 'run-2']) {
        state = elevationReducer(state, setRunCrownLine({ wallId: 'wall-1', runId, lineId: 'L2' }));
      }
      expect(state.rooms[0].walls[0].crownLineId).toBe('L2');
      expect(state.rooms[0].walls[0].runs.map((run) => run.crownLineId)).toEqual(['L2', 'L2']);
    }
    const next = elevationReducer(state, edit);
    const result = next.rooms[0];
    const resultWall = result.walls[0];
    if (edit.type === addCrownLine.type) {
      expect(edit.payload.id).toEqual(expect.any(String));
      expect(result.crownLines).toEqual([{ id: edit.payload.id, height: 102 }]);
      const defaulted = elevationReducer(next, addCrownLine({ roomId: subject.id }));
      expect(defaulted.rooms[0].crownLines[1].height).toBe(100);
    } else if (edit.type === deleteCrownLine.type) {
      expect(result.crownLines).toEqual([lines[1]]);
      expect(resultWall).not.toHaveProperty('crownLineId');
      for (const run of resultWall.runs) expect(run).not.toHaveProperty('crownLineId');
      expect(roomCrownLines(result, next.settings)[1]).toMatchObject({ id: 'L3', label: 'Crown line 2' });
    } else if (edit.type === setRunCrownLine.type) {
      expect(next).toBe(state);
    } else {
      expect(result.crownLines[0]).toEqual({ id: 'L2', height: 104 });
      expect(resultWall.runs[0].height).toBe(94);
      const main = elevationReducer(next, setRunCrownLine({ ...runBase, lineId: 'main' }));
      expect(main.rooms[0].walls[0].runs[0]).toMatchObject({ crownLineId: 'main', height: 90 });
      const inherited = elevationReducer(main, setRunCrownLine({ ...runBase, lineId: null }));
      expect(inherited.rooms[0].walls[0].runs[0]).not.toHaveProperty('crownLineId');
      expect(inherited.rooms[0].walls[0].runs[0].height).toBe(94);
    }
  });

  it('refuses crown line picks on base runs (ML2)', () => {
    const subject = room({ crownLines: lines, walls: [wall({ runs: [run()] })] });
    const state = { ...createInitialElevationState(null), rooms: [subject], activeRoomId: subject.id };
    for (const lineId of ['L2', 'main', null]) {
      expect(elevationReducer(state, setRunCrownLine({ ...runBase, lineId }))).toBe(state);
    }
  });
});
