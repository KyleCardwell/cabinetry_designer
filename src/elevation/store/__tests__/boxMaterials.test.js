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
  setCabinetInteriorMaterial,
  setItemInterior,
} from '../elevationSlice.js';

const at = { roomId: 'room-1', wallId: 'wall-1', runId: 'run-1' };

describe('box material reducers', () => {
  it('stores eligible cabinet interiors and hand-edited section picks (MT4)', () => {
    let state = createInitialElevationState({ activeRoomId: 'room-1', rooms: [room({
      walls: [wall({ runs: [run({ autoCount: false, items: [auto('c1'), auto('c2'),
        { id: 'panel', kind: 'panel', width: 0.75 }] })] })],
    })] });
    state.layers = { project: { values: { finishGroups: [newFinishGroup([], null, 'P1')] } } };
    const target = { ...at, itemIds: ['c1', 'c2', 'panel'] };
    for (const [value, expected] of [
      [{ kind: 'material', materialId: 'mat-walnut' }, { kind: 'material', materialId: 'mat-walnut' }],
      [{ kind: 'finished' }, { kind: 'finished' }],
      [{ kind: 'finished', finishGroupId: 'P1' }, { kind: 'finished', finishGroupId: 'P1' }],
      [{ kind: 'box' }, { kind: 'box' }],
      [{ kind: 'material', materialId: 'mat-textured-melamine', color: ' Egger Nebraska Oak ' },
        { kind: 'material', materialId: 'mat-textured-melamine', color: 'Egger Nebraska Oak' }],
      [{ kind: 'material', materialId: 'mat-walnut', color: 'Egger Nebraska Oak' },
        { kind: 'material', materialId: 'mat-walnut' }],
      [{ kind: 'material', materialId: 'mat-textured-melamine', color: ' ' },
        { kind: 'material', materialId: 'mat-textured-melamine' }],
      [null, undefined],
    ]) {
      state = elevationReducer(state, setCabinetInteriorMaterial({ ...target, value }));
      expect(gridLeaves(state.rooms[0].walls[0].runs[0].grid).map((leaf) => leaf.interiorMaterial))
        .toEqual([expected, expected, undefined]);
      expect(isRoom(state.rooms[0])).toBe(true);
    }
    for (const value of [{ kind: 'finished', finishGroupId: 'gone' },
      { kind: 'material', materialId: 'gone' }, { kind: 'box', materialId: 'mat-walnut' },
      { kind: 'material', materialId: 'mat-white-melamine', color: 'x'.repeat(61) }]) {
      expect(elevationReducer(state, setCabinetInteriorMaterial({ ...target, value }))).toBe(state);
    }
    const ineligible = { ...state, settings: { ...state.settings, materials: state.settings.materials
      .map((row) => ({ ...row, uses: { ...row.uses, box: false, face: false } })) } };
    expect(elevationReducer(ineligible, setCabinetInteriorMaterial({ ...target,
      value: { kind: 'material', materialId: 'mat-walnut' } }))).toBe(ineligible);
    const interior = setSectionInteriorMaterial(undefined, 'r', { kind: 'finished', finishGroupId: 'gone' });
    state = elevationReducer(state, setItemInterior({ ...target, interior }));
    const leaves = gridLeaves(state.rooms[0].walls[0].runs[0].grid);
    expect(leaves[0].interior).toEqual({ interiorMaterial: { kind: 'finished', finishGroupId: 'gone' } });
    expect(leaves[1].interior).toEqual(leaves[0].interior);
    expect(leaves[1].interior).not.toBe(leaves[0].interior);
    expect(isRoom(state.rooms[0])).toBe(true);
  });

  it('sets and clears project and phase box picks using the settings catalog (MT4)', () => {
    let state = createInitialElevationState({ rooms: [room()] });
    state.layers = { project: { id: 'project', values: {} }, phase: { id: 'phase', values: {} } };
    for (const level of ['project', 'phase']) {
      state = elevationReducer(state, setLayerBoxMaterial({ level, materialId: 'mat-white-melamine' }));
      expect(state.layers[level].values.boxMaterial).toEqual({ materialId: 'mat-white-melamine' });
      expect(elevationReducer(state, setLayerBoxMaterial({ level, materialId: 'mat-walnut' }))).toBe(state);
      state = elevationReducer(state, setLayerBoxMaterial({ level, materialId: null }));
      expect(state.layers[level].values).not.toHaveProperty('boxMaterial');
    }
    for (const payload of [null, { level: 'room', materialId: 'mat-white-melamine' },
      { level: 'project', materialId: 'mat-textured-melamine', color: 'x'.repeat(61) }]) {
      expect(elevationReducer(state, setLayerBoxMaterial(payload))).toBe(state);
    }
    const custom = { ...state, settings: { ...state.settings,
      materials: [{ ...state.settings.materials[0], id: 'team-box' }] } };
    const picked = elevationReducer(custom, setLayerBoxMaterial({ level: 'phase', materialId: 'team-box' }));
    expect(picked.layers.phase.values.boxMaterial).toEqual({ materialId: 'team-box' });
    const empty = { ...state, settings: { ...state.settings, materials: [] } };
    expect(elevationReducer(empty, setLayerBoxMaterial({ level: 'project', materialId: 'mat-white-melamine' }))).toBe(empty);
  });

  it.each([
    {
      behavior: 'sets and removes box picks on multiple cabinet leaves',
      level: 'cabinet',
      picks: [{ materialId: 'mat-black-melamine' }, { materialId: null }],
      expected: [
        [{ materialId: 'mat-black-melamine' }, { materialId: 'mat-black-melamine' }, undefined],
        [undefined, undefined, undefined],
      ],
    },
    {
      behavior: 'refuses an unknown room box material',
      level: 'room',
      picks: [{ materialId: 'nope' }],
      expected: [undefined],
    },
    {
      behavior: 'trims melamine colors and drops color for veneer box picks',
      level: 'room',
      picks: [
        { materialId: 'mat-textured-melamine', color: ' Egger Nebraska Oak ' },
        { materialId: 'mat-prefinished-maple', color: ' Egger Nebraska Oak ' },
        { materialId: 'mat-textured-melamine', color: '   ' },
        { materialId: null },
      ],
      expected: [
        { materialId: 'mat-textured-melamine', color: 'Egger Nebraska Oak' },
        { materialId: 'mat-prefinished-maple' },
        { materialId: 'mat-textured-melamine' },
        undefined,
      ],
    },
  ])('$behavior (MT4)', ({ level, picks, expected }) => {
    let state = createInitialElevationState({ activeRoomId: 'room-1', rooms: [room({
      walls: [wall({ runs: [run({ autoCount: false, items: [auto('c1'), auto('c2'),
        { id: 'panel', kind: 'panel', width: 0.75 }] })] })],
    })] });
    for (const [index, pick] of picks.entries()) {
      const next = elevationReducer(state, setBoxMaterialPick({ ...at, level, itemIds: ['c1', 'c2', 'panel'], ...pick }));
      if (pick.materialId === 'nope') expect(next).toBe(state);
      const updatedRoom = next.rooms[0];
      const actual = level === 'room' ? updatedRoom.boxMaterial
        : gridLeaves(updatedRoom.walls[0].runs[0].grid).map((item) => item.boxMaterial);
      expect(actual).toEqual(expected[index]);
      state = next;
    }
  });
});
