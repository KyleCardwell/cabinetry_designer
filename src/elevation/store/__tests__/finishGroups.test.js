import { describe, expect, it } from 'vitest';
import { auto, room, run, wall } from '../../../test/builders.js';
import { gridLeaves } from '../../model/grid.js';
import { newFinishGroup } from '../../model/finishGroups.js';
import elevationReducer, {
  addLayerFinishGroup,
  createInitialElevationState,
  deleteLayerFinishGroup,
  setFinishGroupPick,
  setLayerFinishGroupPick,
  setPartFinishGroup,
  updateLayerFinishGroup,
} from '../elevationSlice.js';

const PROJECT = { ...newFinishGroup([], null, 'P1'), materialId: 'mat-walnut',
  sheetMaterialId: null, finish: 'Natural', wireBrushed: true, grain: 'horizontal', edgeband: 'Black' };
const PHASE = newFinishGroup([], null, 'H1');
const SECOND = { ...PHASE, id: 'H2', label: 'B', materialId: 'mat-white-oak' };
const apply = (state, ...actions) => actions.reduce(elevationReducer, state);
const at = { roomId: 'room-1', wallId: 'wall-1', runId: 'run-1' };

describe('finish group reducers', () => {
  it.each([
    {
      behavior: 'adds a blank phase group with label A and a fresh id',
      values: {},
      actions: () => [addLayerFinishGroup({ level: 'phase', baseId: null })],
      expected: (id) => ({ finishGroups: [{ id, label: 'A', materialId: null,
        sheetMaterialId: null, finish: '', wireBrushed: false, grain: null, edgeband: null }] }),
    },
    {
      behavior: 'copies project walnut and Natural finish fields into phase group B',
      values: { finishGroups: [PHASE] },
      actions: () => [addLayerFinishGroup({ level: 'phase', baseId: 'P1' })],
      expected: (id) => ({ finishGroups: [PHASE, { ...PROJECT, id, label: 'B' }] }),
    },
    {
      behavior: 'allows two groups with identical material and finish fields',
      values: { finishGroups: [PHASE, SECOND] },
      actions: () => [updateLayerFinishGroup({ level: 'phase', groupId: 'H2', group: { ...PHASE, label: 'B' } })],
      expected: () => ({ finishGroups: [PHASE, { ...PHASE, id: 'H2', label: 'B' }] }),
    },
    {
      behavior: 'deletes the last phase group and clears its default pick',
      values: { finishGroups: [PHASE], finishGroupId: 'H1' },
      actions: () => [deleteLayerFinishGroup({ level: 'phase', groupId: 'H1' })],
      expected: () => ({}),
      initialRoomPick: 'H1',
      roomPick: 'H1',
    },
    {
      behavior: 'refuses a phase group as the project default',
      values: { finishGroups: [PHASE] },
      actions: () => [setLayerFinishGroupPick({ level: 'project', groupId: 'H1' })],
      expected: () => ({ finishGroups: [PHASE] }),
    },
    {
      behavior: 'stores the room pick and refuses an unknown replacement',
      values: { finishGroups: [PHASE] },
      actions: () => [setFinishGroupPick({ roomId: 'room-1', level: 'room', groupId: 'H1' }),
        setFinishGroupPick({ roomId: 'room-1', level: 'room', groupId: 'nope' })],
      expected: () => ({ finishGroups: [PHASE] }),
      roomPick: 'H1',
    },
  ])('$behavior (MT4.2)', ({ values, actions, expected, initialRoomPick, roomPick }) => {
    const state = createInitialElevationState({ rooms: [room(initialRoomPick ? { finishGroupId: initialRoomPick } : {})] });
    state.layers = {
      project: { id: 'project', values: { finishGroups: [PROJECT] } },
      phase: { id: 'phase', values },
    };
    const dispatched = actions();
    const next = apply(state, ...dispatched);
    if (dispatched[0].type === addLayerFinishGroup.type) {
      expect(dispatched[0].payload.id).toMatch(/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i);
    }
    expect(next.layers.phase.values).toEqual(expected(dispatched[0].payload.id));
    expect(next.layers.project.values).toEqual({ finishGroups: [PROJECT] });
    expect(next.rooms[0].finishGroupId).toBe(roomPick);
  });

  it('trims group edits, validates lists and sets or clears layer, run and cabinet picks (MT3)', () => {
    const state = createInitialElevationState({ activeRoomId: 'room-1', rooms: [room({
      walls: [wall({ runs: [run({ autoCount: false, items: [auto('c1'), auto('c2'),
        { id: 'panel', kind: 'panel', width: 0.75 }] })] })],
    })] });
    state.layers = {
      project: { id: 'project', values: { finishGroups: [PROJECT] } },
      phase: { id: 'phase', values: { finishGroups: [PHASE, SECOND] } },
    };
    const edited = apply(state,
      updateLayerFinishGroup({ level: 'phase', groupId: 'H1', group: { ...PHASE,
        id: 'replacement', finish: ' Natural ', edgeband: ' Black ' } }),
      updateLayerFinishGroup({ level: 'phase', groupId: 'H2', group: { ...SECOND, edgeband: '  ' } }),
      setLayerFinishGroupPick({ level: 'project', groupId: 'P1' }),
      setLayerFinishGroupPick({ level: 'phase', groupId: 'P1' }),
      setLayerFinishGroupPick({ level: 'phase', groupId: 'H1' }),
      setFinishGroupPick({ ...at, level: 'room', groupId: 'H1' }),
      setFinishGroupPick({ ...at, level: 'run', groupId: 'P1' }),
      setFinishGroupPick({ ...at, level: 'cabinet', itemIds: ['c1', 'c2', 'panel'], groupId: 'H1' }),
    );
    expect(edited.layers.phase.values).toEqual({ finishGroups: [
      { ...PHASE, finish: 'Natural', edgeband: 'Black' }, SECOND,
    ], finishGroupId: 'H1' });
    expect(edited.layers.project.values.finishGroupId).toBe('P1');
    const pickedRun = edited.rooms[0].walls[0].runs[0];
    expect(pickedRun.finishGroupId).toBe('P1');
    expect(gridLeaves(pickedRun.grid).map((item) => item.finishGroupId)).toEqual(['H1', 'H1', undefined]);
    for (const action of [
      addLayerFinishGroup(null),
      addLayerFinishGroup({ level: 'team' }),
      addLayerFinishGroup({ level: 'project', baseId: 'H1' }),
      addLayerFinishGroup({ level: 'phase', id: 'P1' }),
      updateLayerFinishGroup({ level: 'phase', groupId: 'H2', group: { ...SECOND, label: 'A' } }),
      updateLayerFinishGroup({ level: 'phase', groupId: 'H2', group: { ...SECOND, materialId: 12 } }),
      updateLayerFinishGroup({ level: 'phase', groupId: 'H2', group: { ...SECOND, extra: true } }),
      updateLayerFinishGroup({ level: 'phase', groupId: 'H2', group: { ...SECOND, name: 'Oak' } }),
      deleteLayerFinishGroup({ level: 'project', groupId: 'H1' }),
      setLayerFinishGroupPick({ level: 'phase', groupId: 'unknown' }),
      setFinishGroupPick({ ...at, level: 'wall', groupId: 'H1' }),
      setFinishGroupPick({ ...at, level: 'run', runId: 'missing', groupId: 'H1' }),
      setFinishGroupPick({ ...at, level: 'cabinet', itemIds: null, groupId: 'H1' }),
    ]) expect(apply(edited, action)).toBe(edited);
    const missingLayers = { ...edited, layers: { project: null, phase: null } };
    expect(apply(missingLayers, addLayerFinishGroup({ level: 'phase' }))).toBe(missingLayers);
    const cleared = apply(edited,
      setLayerFinishGroupPick({ level: 'project', groupId: null }),
      setLayerFinishGroupPick({ level: 'phase', groupId: null }),
      setFinishGroupPick({ ...at, level: 'room', groupId: null }),
      setFinishGroupPick({ ...at, level: 'run', groupId: null }),
      setFinishGroupPick({ ...at, level: 'cabinet', itemIds: ['c1', 'c2'], groupId: null }),
    );
    expect(cleared.layers.project.values).not.toHaveProperty('finishGroupId');
    expect(cleared.layers.phase.values).not.toHaveProperty('finishGroupId');
    expect(cleared.rooms[0]).not.toHaveProperty('finishGroupId');
    const clearedRun = cleared.rooms[0].walls[0].runs[0];
    expect(clearedRun).not.toHaveProperty('finishGroupId');
    expect(gridLeaves(clearedRun.grid).every((item) => !Object.hasOwn(item, 'finishGroupId'))).toBe(true);
  });

  it('clears project and open phase defaults, boxes too, when their project group is deleted (MT6.2)', () => {
    const state = createInitialElevationState({ rooms: [room()] });
    state.layers = {
      project: { id: 'project', values: { finishGroups: [PROJECT], boxMaterial: { finishGroupId: 'P1' } } },
      phase: { id: 'phase', values: { finishGroupId: 'P1', boxMaterial: { finishGroupId: 'P1' } } },
    };
    const next = apply(state, deleteLayerFinishGroup({ level: 'project', groupId: 'P1' }));
    expect(next.layers.project.values).toEqual({});
    expect(next.layers.phase.values).toEqual({});
  });

  it('sets and clears part picks, removes empty entries and refuses cabinet leaf keys (MT3)', () => {
    const state = createInitialElevationState({ activeRoomId: 'room-1', rooms: [room({
      walls: [wall({ runs: [run({ autoCount: false, items: [auto('cab')] })] })],
      reportParts: { shelf: { note: 'Shop note' } },
    })] });
    state.layers.phase = { id: 'phase', values: { finishGroups: [PHASE] } };
    const picked = apply(state,
      setPartFinishGroup({ key: 'shelf', groupId: 'H1' }),
      setPartFinishGroup({ key: 'top', groupId: 'H1' }),
    );
    expect(picked.rooms[0].reportParts).toEqual({
      shelf: { note: 'Shop note', finishGroupId: 'H1' }, top: { finishGroupId: 'H1' },
    });
    for (const action of [
      setPartFinishGroup({ key: 'cab', groupId: 'H1' }),
      setPartFinishGroup({ key: 'cab', groupId: null }),
      setPartFinishGroup({ key: 'shelf', groupId: 'missing' }),
      setPartFinishGroup({ key: '', groupId: 'H1' }),
    ]) expect(apply(picked, action)).toBe(picked);
    const cleared = apply(picked,
      setPartFinishGroup({ key: 'shelf', groupId: null }),
      setPartFinishGroup({ key: 'top', groupId: null }),
    );
    expect(cleared.rooms[0].reportParts).toEqual({ shelf: { note: 'Shop note' } });
  });
});
