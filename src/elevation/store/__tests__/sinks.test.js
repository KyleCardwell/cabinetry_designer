import { describe, expect, it } from 'vitest';
import { fixed, room, run, wall } from '../../../test/builders.js';
import elevationReducer, {
  addSink, createInitialElevationState, removeSink, updateSink,
} from '../elevationSlice.js';
import { isElevationDocument, isSinkList, toElevationDocument } from '../persistence.js';

const sink = {
  id: 'sink-1', shape: 'oval', width: 19, depth: 16, mount: 'undermount', setback: 3,
  from: 'C', to: 'C',
};
const initial = {
  ...createInitialElevationState(),
  rooms: [room({ wallOrder: ['wall-1'], walls: [wall({ runs: [run({ items: [fixed('C', 30)] })] })] })],
  activeRoomId: 'room-1',
  activeWallId: 'wall-1',
};
const target = { wallId: 'wall-1', runId: 'run-1' };
const currentRun = (state) => state.rooms[0].walls[0].runs[0];

describe('sink data', () => {
  it.each([sink])('validates sink lists and their stored run field (PL2)', (cellSink) => {
    const positionless = { ...cellSink };
    delete positionless.from;
    delete positionless.to;
    const typed = { ...positionless, at: { from: 'left', x: 30 } };
    const valid = [
      [cellSink], [typed],
      [{ ...typed, at: { from: 'right', x: -12 }, offset: -1.5 }],
      [{ ...cellSink, shape: 'round', depth: 19, mount: 'drop_in', setback: 0 }],
      [{ ...cellSink, shape: 'rectangle', radius: 12, mount: 'vessel', height: 5 }],
      [cellSink, { ...cellSink, id: 'sink-2', radius: 0, height: 1, offset: 0 }],
    ];
    const invalid = [
      [{ ...cellSink, at: { from: 'left', x: 30 } }],
      [{ ...cellSink, shape: 'farm' }], [{ ...cellSink, width: 0 }],
      [cellSink, cellSink], [{ ...cellSink, faucet: {} }],
      [{ ...cellSink, shape: 'round' }],
      ...['id', 'from', 'to'].flatMap((key) => ['', null, 1, undefined]
        .map((value) => [{ ...cellSink, [key]: value }])),
      ...['width', 'depth', 'height'].flatMap((key) => [0, -1, Infinity, NaN, '1', null]
        .map((value) => [{ ...cellSink, [key]: value }])),
      ...['radius', 'setback'].flatMap((key) => [-1, Infinity, NaN, '1', null]
        .map((value) => [{ ...cellSink, [key]: value }])),
      ...[Infinity, NaN, '1', null].map((offset) => [{ ...cellSink, offset }]),
      [{ ...cellSink, setback: undefined }], [{ ...cellSink, mount: 'wall' }],
      [positionless], [{ ...positionless, from: 'C' }], [{ ...positionless, to: 'C' }],
      ...[null, [], {}, { from: 'middle', x: 0 }, { from: 'left', x: Infinity },
        { from: 'left', x: '30' }, { from: 'left', x: 30, extra: true }]
        .map((at) => [{ ...positionless, at }]),
      [], new Array(1), [null], [[]], ['sink'], null, {}, 'sinks',
    ];
    for (const [lists, expected] of [[valid, true], [invalid, false]]) {
      for (const sinks of lists) {
        expect(isSinkList(sinks), JSON.stringify(sinks)).toBe(expected);
        const document = toElevationDocument(initial);
        currentRun(document).sinks = sinks;
        expect(isElevationDocument(document), JSON.stringify(sinks)).toBe(expected);
      }
    }
  });

  it('adds sinks, switches placement atomically and removes the empty list (PL2)', () => {
    let state = elevationReducer(initial, addSink({ ...target, sink }));
    expect(currentRun(state).sinks).toEqual([sink]);
    state = elevationReducer(state, addSink({ ...target, sink: { ...sink, id: 'sink-2' } }));
    expect(currentRun(state).sinks).toHaveLength(2);
    for (const invalid of [sink, { ...sink, id: 'bad', width: 0 }]) {
      expect(elevationReducer(state, addSink({ ...target, sink: invalid }))).toEqual(state);
    }
    const edit = { ...target, sinkId: sink.id };
    state = elevationReducer(state, updateSink({
      ...edit, patch: { from: undefined, to: undefined, at: { from: 'right', x: 12 } },
    }));
    const typed = { ...sink, at: { from: 'right', x: 12 } };
    delete typed.from;
    delete typed.to;
    expect(currentRun(state).sinks[0]).toEqual(typed);
    expect(currentRun(state).sinks[0]).not.toHaveProperty('from');
    expect(currentRun(state).sinks[0]).not.toHaveProperty('to');
    for (const patch of [{ width: 0 }, { faucet: {} }, { id: 'sink-2' }, { from: 'C', to: 'C' },
      { at: undefined }, { shape: 'round' }, { width: undefined }]) {
      expect(elevationReducer(state, updateSink({ ...edit, patch }))).toEqual(state);
    }
    state = elevationReducer(state, updateSink({
      ...edit, patch: { at: undefined, from: 'C', to: 'C', offset: 2 },
    }));
    state = elevationReducer(state, updateSink({ ...edit, patch: { offset: undefined } }));
    expect(currentRun(state).sinks[0]).toEqual(sink);
    expect(currentRun(toElevationDocument(state)).sinks).toEqual(currentRun(state).sinks);
    state = elevationReducer(state, removeSink(edit));
    expect(currentRun(state).sinks).toEqual([{ ...sink, id: 'sink-2' }]);
    state = elevationReducer(state, removeSink({ ...target, sinkId: 'sink-2' }));
    expect(currentRun(state)).not.toHaveProperty('sinks');
  });
});
