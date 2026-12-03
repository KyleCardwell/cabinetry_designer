import { describe, expect, it } from 'vitest';
import { auto, room, run, wall } from '../../../test/builders.js';
import { DEFAULT_DOOR_STYLE } from '../../model/doorStyles.js';
import elevationReducer, {
  addDoorStyle,
  addLayerDoorStyle,
  createInitialElevationState,
  deleteDoorStyle,
  deleteLayerDoorStyle,
  setDoorStylePick,
  setLayerDoorStylePick,
  setPartStyle,
  updateLayerDoorStyle,
} from '../elevationSlice.js';

const { name, ...UNNAMED } = DEFAULT_DOOR_STYLE;
void name;
const PROJECT = { ...UNNAMED, id: 'P1', label: 'A', thickness: 1.25 };
const PHASE = { ...UNNAMED, id: 'H1', label: 'A', thickness: 1 };
const apply = (state, ...actions) => actions.reduce(elevationReducer, state);

describe('project and phase door style reducers', () => {
  it.each([
    {
      behavior: 'copies the team default into an empty phase with a fresh id and label A',
      values: {},
      action: () => addLayerDoorStyle({ level: 'phase', baseId: null }),
      expected: (id) => ({ doorStyles: [{ ...UNNAMED, id, label: 'A' }] }),
    },
    {
      behavior: 'copies a project style into the phase with label B',
      values: { doorStyles: [PHASE] },
      action: () => addLayerDoorStyle({ level: 'phase', baseId: 'P1' }),
      expected: (id) => ({ doorStyles: [PHASE, { ...PROJECT, id, label: 'B' }] }),
    },
    {
      behavior: 'deletes a phase style and clears its own default picks',
      values: { doorStyles: [PHASE], doorStyleId: 'H1', drawerFrontStyleId: 'H1', panelStyleId: 'H1' },
      action: () => deleteLayerDoorStyle({ level: 'phase', styleId: 'H1' }),
      expected: () => ({}),
    },
    {
      behavior: 'refuses a phase style as a project default',
      values: { doorStyles: [PHASE] },
      action: () => setLayerDoorStylePick({ level: 'project', key: 'doorStyleId', styleId: 'H1' }),
      expected: () => ({ doorStyles: [PHASE] }),
    },
  ])('$behavior (PS1)', ({ values, action, expected }) => {
    const state = createInitialElevationState({ rooms: [room({ doorStyleId: 'H1' })] });
    state.layers = {
      project: { id: 'project-1', values: { doorStyles: [PROJECT] } },
      phase: { id: 'phase-1', values },
    };
    const dispatched = action();
    const next = apply(state, dispatched);
    if (dispatched.type === addLayerDoorStyle.type) {
      expect(dispatched.payload.id).toMatch(/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i);
      expect(['P1', 'H1']).not.toContain(dispatched.payload.id);
    }
    expect(next.layers.phase.values).toEqual(expected(dispatched.payload.id));
    expect(next.layers.project.values).toEqual({ doorStyles: [PROJECT] });
    expect(next.rooms[0].doorStyleId).toBe('H1');
  });

  it('accepts layer styles for room and part picks and room-style reassignment (PS1)', () => {
    const state = createInitialElevationState({
      activeRoomId: 'room-1',
      rooms: [room({ walls: [wall({ runs: [run({
        autoCount: false,
        items: [auto('c1')],
        ends: { left: { type: 'end_panel' }, right: { type: 'filler' } },
      })] })] })],
    });
    state.layers = {
      project: { id: 'project-1', values: { doorStyles: [PROJECT] } },
      phase: { id: 'phase-1', values: { doorStyles: [PHASE] } },
    };
    const picked = apply(state,
      setDoorStylePick({ level: 'room', key: 'doorStyleId', styleId: 'H1' }),
      setPartStyle({ wallId: 'wall-1', runId: 'run-1', part: 'runEnd', side: 'left', styleId: 'P1' }),
    );
    expect(picked.rooms[0].doorStyleId).toBe('H1');
    expect(picked.rooms[0].walls[0].runs[0]).toMatchObject({
      _doorThickness: 1, ends: { left: { styleId: 'P1' } },
    });
    const moved = apply(picked,
      addDoorStyle({ id: 'R1' }),
      setDoorStylePick({ level: 'room', key: 'doorStyleId', styleId: 'R1' }),
      deleteDoorStyle({ styleId: 'R1', reassignTo: 'H1' }),
    );
    expect(moved.rooms[0].doorStyleId).toBe('H1');
    expect(moved.rooms[0]).not.toHaveProperty('doorStyles');
  });

  it('validates layer edits and picks and syncs linked thickness into every room (PS1)', () => {
    const state = createInitialElevationState({
      rooms: ['room-1', 'room-2'].map((id) => room({ id, walls: [wall({ runs: [run({
        autoCount: false, items: [auto('c1')],
      })] })] })),
    });
    state.layers = { project: { id: 'project-1', values: {} }, phase: { id: 'phase-1', values: {} } };
    const added = apply(state,
      addLayerDoorStyle({ level: 'project', baseId: 'default', id: 'P1' }),
      addLayerDoorStyle({ level: 'project', baseId: 'P1', id: 'P2' }),
      addLayerDoorStyle({ level: 'phase', baseId: 'P1', id: 'H1' }),
      addLayerDoorStyle({ level: 'phase', baseId: 'H1', id: 'H2' }),
      setLayerDoorStylePick({ level: 'project', key: 'doorStyleId', styleId: 'P1' }),
      setLayerDoorStylePick({ level: 'phase', key: 'doorStyleId', styleId: 'H1' }),
      setLayerDoorStylePick({ level: 'phase', key: 'drawerFrontStyleId', styleId: 'P1' }),
      setLayerDoorStylePick({ level: 'phase', key: 'panelStyleId', styleId: 'sheet' }),
    );
    expect(added.layers.phase.values).toMatchObject({
      doorStyleId: 'H1', drawerFrontStyleId: 'P1', panelStyleId: 'sheet',
    });
    const edited = apply(added, updateLayerDoorStyle({
      level: 'phase', styleId: 'H1', style: { ...PHASE, id: 'other', label: 'C' },
    }));
    expect(edited.layers.phase.values.doorStyles[0]).toEqual({ ...PHASE, label: 'C' });
    expect(edited.rooms.map((entry) => entry.walls[0].runs[0]._doorThickness)).toEqual([1, 1]);
    const invalid = [
      addLayerDoorStyle(null),
      addLayerDoorStyle({ level: 'room' }),
      addLayerDoorStyle({ level: 'project', baseId: 'H1' }),
      addLayerDoorStyle({ level: 'phase', baseId: 'missing' }),
      addLayerDoorStyle({ level: 'phase', id: 'P1' }),
      updateLayerDoorStyle({ level: 'phase', styleId: 'H1', style: { ...PHASE, label: 'B' } }),
      updateLayerDoorStyle({ level: 'phase', styleId: 'H1', style: { ...PHASE, thickness: 0 } }),
      deleteLayerDoorStyle({ level: 'project', styleId: 'H1' }),
      setLayerDoorStylePick({ level: 'project', key: 'doorStyleId', styleId: 'sheet' }),
      setLayerDoorStylePick({ level: 'phase', key: 'other', styleId: 'P1' }),
      setLayerDoorStylePick({ level: 'phase', key: 'doorStyleId', styleId: 'missing' }),
    ];
    for (const action of invalid) expect(apply(edited, action)).toBe(edited);
    const reset = apply(edited,
      setLayerDoorStylePick({ level: 'phase', key: 'doorStyleId', styleId: 'default' }),
      setLayerDoorStylePick({ level: 'phase', key: 'drawerFrontStyleId', styleId: null }),
      setLayerDoorStylePick({ level: 'phase', key: 'panelStyleId', styleId: null }),
    );
    expect(reset.layers.phase.values).toEqual({
      doorStyles: edited.layers.phase.values.doorStyles, doorStyleId: 'default',
    });
    const inherited = apply(reset,
      updateLayerDoorStyle({ level: 'project', styleId: 'P1', style: PROJECT }),
      setLayerDoorStylePick({ level: 'phase', key: 'doorStyleId', styleId: null }),
    );
    expect(inherited.rooms.map((entry) => entry.walls[0].runs[0]._doorThickness)).toEqual([1.25, 1.25]);
  });
});
