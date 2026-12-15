import { describe, expect, it } from 'vitest';
import { auto, room, run, wall } from '../../../test/builders.js';
import { gridLeaves } from '../../model/grid.js';
import { newFinishGroup } from '../../model/finishGroups.js';
import { setSectionInteriorMaterial } from '../../model/interiorTree.js';
import { isRoom } from '../documentValidation.js';
import elevationReducer, {
  createInitialElevationState,
  setBoxMaterialPick,
  setLayerBoxMaterial,
  setItemInterior,
} from '../elevationSlice.js';

const at = { roomId: 'room-1', wallId: 'wall-1', runId: 'run-1' };

describe('box material reducers', () => {
  it('stores shape-checked section box picks on cabinet interiors (MT4.2)', () => {
    let state = createInitialElevationState({ activeRoomId: 'room-1', rooms: [room({
      walls: [wall({ runs: [run({ autoCount: false, items: [auto('c1'), auto('c2'),
        { id: 'panel', kind: 'panel', width: 0.75 }] })] })],
    })] });
    const target = { ...at, itemIds: ['c1', 'c2', 'panel'] };
    const interior = setSectionInteriorMaterial(undefined, 'r', { finishGroupId: 'gone' });
    state = elevationReducer(state, setItemInterior({ ...target, interior }));
    const leaves = gridLeaves(state.rooms[0].walls[0].runs[0].grid);
    expect(leaves[0].interior).toEqual({ interiorMaterial: { finishGroupId: 'gone' } });
    expect(leaves[1].interior).toEqual(leaves[0].interior);
    expect(leaves[1].interior).not.toBe(leaves[0].interior);
    expect(isRoom(state.rooms[0])).toBe(true);
    for (const value of [{ kind: 'box' }, { materialId: 'mat-walnut', finish: ' untrimmed ' }]) {
      expect(setSectionInteriorMaterial(interior, 'r', value)).toBe(interior);
      expect(elevationReducer(state, setItemInterior({ ...target, interior: { interiorMaterial: value } }))).toBe(state);
    }
  });

  it.each([
    ['project', false],
    ['phase', true],
  ])('stores only visible finish groups and eligible catalog box picks at %s level (MT4.2)', (level, allowsPhase) => {
    let state = createInitialElevationState({ rooms: [room()] });
    state.layers = {
      project: { id: 'project', values: { finishGroups: [newFinishGroup([], null, 'P1')] } },
      phase: { id: 'phase', values: { finishGroups: [newFinishGroup([], null, 'H1')] } },
    };
    const phasePick = elevationReducer(state, setLayerBoxMaterial({ level, pick: { finishGroupId: 'H1' } }));
    if (allowsPhase) expect(phasePick.layers[level].values.boxMaterial).toEqual({ finishGroupId: 'H1' });
    else expect(phasePick).toBe(state);
    state = phasePick;
    for (const pick of [{ finishGroupId: 'P1' }, { materialId: 'mat-white-melamine', finish: ' White ' }]) {
      state = elevationReducer(state, setLayerBoxMaterial({ level, pick }));
      expect(state.layers[level].values.boxMaterial).toEqual(pick.finish ? { ...pick, finish: 'White' } : pick);
    }
    for (const pick of [undefined, { finishGroupId: 'gone' }, { materialId: 'gone' },
      { materialId: 'mat-walnut' }, { materialId: 'mat-white-melamine', finish: 'x'.repeat(61) },
      { materialId: 'mat-white-melamine', color: 'White' }]) {
      expect(elevationReducer(state, setLayerBoxMaterial({ level, pick }))).toBe(state);
    }
    state = elevationReducer(state, setLayerBoxMaterial({ level, pick: null }));
    expect(state.layers[level].values).not.toHaveProperty('boxMaterial');
    const custom = { ...state, settings: { ...state.settings,
      materials: [{ ...state.settings.materials[0], id: 'team-box' }] } };
    const picked = elevationReducer(custom, setLayerBoxMaterial({ level, pick: { materialId: 'team-box' } }));
    expect(picked.layers[level].values.boxMaterial).toEqual({ materialId: 'team-box' });
    const empty = { ...state, settings: { ...state.settings, materials: [] } };
    expect(elevationReducer(empty, setLayerBoxMaterial({ level, pick: { materialId: 'mat-white-melamine' } }))).toBe(empty);
  });

  it.each([
    ['mat-walnut', { materialId: 'mat-walnut', finish: 'Ebony' }],
    ['mat-prefinished-maple', { materialId: 'mat-prefinished-maple' }],
  ])('normalizes finishes for eligible %s room box picks (MT4.2)', (materialId, expected) => {
    let state = createInitialElevationState({ activeRoomId: 'room-1', rooms: [room()] });
    state.settings.materials = state.settings.materials.map((row) => row.id === 'mat-walnut'
      ? { ...row, uses: { ...row.uses, box: true } } : row);
    for (const [pick, stored] of [
      [{ materialId, finish: ' Ebony ' }, expected],
      [{ materialId, finish: '   ' }, { materialId }],
      [{ materialId: 'mat-textured-melamine', finish: ' Egger Nebraska Oak ' },
        { materialId: 'mat-textured-melamine', finish: 'Egger Nebraska Oak' }],
      [null, undefined],
    ]) {
      state = elevationReducer(state, setBoxMaterialPick({ ...at, level: 'room', pick }));
      expect(state.rooms[0].boxMaterial).toEqual(stored);
    }
    for (const pick of [{ materialId: 'gone' }, { materialId: 'mat-white-oak' },
      { materialId: 'mat-walnut', finish: 'x'.repeat(61) },
      { materialId: 'mat-white-melamine', finish: 42 },
      { materialId: 'mat-white-melamine', extra: true }]) {
      expect(elevationReducer(state, setBoxMaterialPick({ ...at, level: 'room', pick }))).toBe(state);
    }
  });

  it('sets and clears group and material box picks on multiple cabinet leaves (MT4.2)', () => {
    let state = createInitialElevationState({ activeRoomId: 'room-1', rooms: [room({
      walls: [wall({ runs: [run({ autoCount: false, items: [auto('c1'), auto('c2'),
        { id: 'panel', kind: 'panel', width: 0.75 }] })] })],
    })] });
    state.layers = { phase: { values: { finishGroups: [newFinishGroup([], null, 'H1')] } } };
    const target = { ...at, level: 'cabinet', itemIds: ['c1', 'c2', 'panel'] };
    expect(elevationReducer(state, setBoxMaterialPick({ ...target, pick: { finishGroupId: 'gone' } }))).toBe(state);
    for (const [pick, expected] of [
      [{ finishGroupId: 'H1' }, { finishGroupId: 'H1' }],
      [{ materialId: 'mat-black-melamine', finish: ' Black ' }, { materialId: 'mat-black-melamine', finish: 'Black' }],
      [null, undefined],
    ]) {
      state = elevationReducer(state, setBoxMaterialPick({ ...target, pick }));
      expect(gridLeaves(state.rooms[0].walls[0].runs[0].grid).map((item) => item.boxMaterial))
        .toEqual([expected, expected, undefined]);
    }
    state = elevationReducer(state, setBoxMaterialPick({ ...at, level: 'room', pick: { finishGroupId: 'H1' } }));
    expect(state.rooms[0].boxMaterial).toEqual({ finishGroupId: 'H1' });
  });
});
