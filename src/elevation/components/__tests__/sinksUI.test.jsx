import { expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../../model/constants.js';
import { runScene } from '../../model/runScene.js';
import { sinkCentre } from '../../model/sinks.js';
import elevationReducer, { createInitialElevationState, updateSink } from '../../store/elevationSlice.js';
import { auto, room, run, wall } from '../../../test/builders.js';
import { addSinkOnCell } from '../properties/AddSinkButton.jsx';
import { sinkTargetPatch } from '../properties/SinkRow.jsx';

it('adds a sink over a cell and switches its current centre to a typed position (PL2)', () => {
  let state = createInitialElevationState({
    settings: structuredClone(DEFAULT_SETTINGS), activeRoomId: 'room-1',
    rooms: [room({ walls: [wall({ runs: [run({
      x: 10, width: 60, autoCount: false, top: 'wood', items: [auto('C')],
      ends: { left: { type: 'none' }, right: { type: 'none' } },
    })] })] })],
  });
  const subject = state.rooms[0];
  const support = subject.walls[0];
  const cabinetRun = support.runs[0];
  const cells = runScene(subject, support, cabinetRun, state.settings).cells.pieces;
  const piece = cells.find(({ id }) => id === 'C');
  const actions = [];
  const dispatch = (action) => {
    actions.push(action);
    state = elevationReducer(state, action);
  };

  addSinkOnCell(dispatch, { room: subject, wall: support, run: cabinetRun, piece, settings: state.settings });
  expect(actions).toHaveLength(1);
  const sink = actions[0].payload.sink;
  expect(actions[0]).toEqual({ type: 'elevation/addSink', payload: {
    wallId: support.id, runId: cabinetRun.id,
    sink: { id: expect.any(String), shape: 'oval', width: 19, depth: 16,
      mount: 'undermount', setback: 3, from: 'C', to: 'C' },
  } });
  expect(sink.id).toMatch(/^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i);
  expect(state.rooms[0].walls[0].runs[0].sinks).toEqual([sink]);

  const target = { wallId: support.id, runId: cabinetRun.id, sinkId: sink.id };
  for (const offset of [undefined, -1.5]) {
    dispatch(updateSink({ ...target, patch: { ...sink, offset, at: undefined } }));
    const current = state.rooms[0].walls[0].runs[0].sinks[0];
    const { u } = sinkCentre(current, cabinetRun, cells);
    const patch = sinkTargetPatch(current, cabinetRun, cells, 'from', '');
    dispatch(updateSink({ ...target, patch }));
    const typed = state.rooms[0].walls[0].runs[0].sinks[0];
    expect(typed.at).toEqual({ from: 'left', x: u - cabinetRun.x });
    expect(typed).not.toHaveProperty('from');
    expect(typed).not.toHaveProperty('to');
    expect(sinkCentre(typed, cabinetRun, cells)).toEqual({ u });
  }
});
