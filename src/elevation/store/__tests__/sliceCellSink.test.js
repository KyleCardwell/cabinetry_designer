import { expect, it } from 'vitest';
import { auto, room, run, wall } from '../../../test/builders.js';
import { gridLeaves } from '../../model/grid.js';
import elevationReducer, {
  createInitialElevationState, setCabinetPurpose, setCellSink,
} from '../elevationSlice.js';
import { isElevationDocument, toElevationDocument } from '../persistence.js';

it('sets sink purposes and merges explicit sink overrides at any cell depth (PL2.1)', () => {
  const cabinetRun = run({ autoCount: false, items: [auto('C'), { id: 'V', kind: 'void', width: 30 }] });
  cabinetRun.grid.cells[1].node = {
    id: 'nested', cols: [{ id: 'column', size: null, sizeMode: 'auto' }],
    rows: ['top', 'bottom'].map((id) => ({ id, size: null, sizeMode: 'auto' })),
    cells: [
      { id: 'top-cell', col: 0, row: 0, colSpan: 1, rowSpan: 1, node: { id: 'V', kind: 'void' } },
      { id: 'bottom-cell', col: 0, row: 1, colSpan: 1, rowSpan: 1, node: { id: 'N', kind: 'cabinet' } },
    ],
  };
  let state = createInitialElevationState();
  state = { ...state, activeRoomId: 'room-1', rooms: [room({
    wallOrder: ['wall-1'], walls: [wall({ runs: [cabinetRun] })],
  })] };
  const at = { wallId: 'wall-1', runId: 'run-1' };
  const leaves = () => gridLeaves(state.rooms[0].walls[0].runs[0].grid);

  state = elevationReducer(state, setCabinetPurpose({ ...at, itemIds: ['C', 'V', 'N'], purpose: 'sink' }));
  expect(leaves().map(({ purpose }) => purpose)).toEqual(['sink', 'sink', 'sink']);
  for (const cellId of ['C', 'V', 'N']) {
    state = elevationReducer(state, setCellSink({ ...at, cellId, patch: { width: 30 } }));
    expect(leaves().find(({ id }) => id === cellId).sink).toEqual({ width: 30 });
    state = elevationReducer(state, setCellSink({ ...at, cellId, patch: { width: undefined } }));
    expect(leaves().find(({ id }) => id === cellId)).not.toHaveProperty('sink');
    state = elevationReducer(state, setCellSink({ ...at, cellId, patch: { width: 30 } }));
  }
  state = elevationReducer(state, setCellSink({ ...at, cellId: 'V', patch: { offset: -2, spanTo: 'missing' } }));
  expect(leaves().find(({ id }) => id === 'V').sink).toEqual({ width: 30, offset: -2, spanTo: 'missing' });
  for (const patch of [{ width: 0 }, { faucet: {} }, { shape: 'farm' }, { offset: Infinity }]) {
    expect(elevationReducer(state, setCellSink({ ...at, cellId: 'V', patch }))).toBe(state);
  }
  const saved = toElevationDocument(state);
  expect(isElevationDocument(saved)).toBe(true);
  expect(gridLeaves(saved.rooms[0].walls[0].runs[0].grid)).toEqual(leaves());
  for (const locked of [{ ...state, cloud: { room: { readOnly: true } } }, { ...state, source: 'version' }]) {
    expect(elevationReducer(locked, setCellSink({ ...at, cellId: 'V', patch: { width: 25 } }))).toBe(locked);
  }
  state = elevationReducer(state, setCabinetPurpose({ ...at, itemIds: ['C', 'V'], purpose: 'trash' }));
  expect(leaves().find(({ id }) => id === 'C')).toMatchObject({ purpose: 'trash' });
  expect(leaves().find(({ id }) => id === 'C')).not.toHaveProperty('sink');
  expect(leaves().find(({ id }) => id === 'V')).toEqual({
    id: 'V', kind: 'void', purpose: 'sink', sink: { width: 30, offset: -2, spanTo: 'missing' },
  });
  expect(elevationReducer(state, setCellSink({ ...at, cellId: 'C', patch: { width: 30 } }))).toBe(state);
  state = elevationReducer(state, setCabinetPurpose({ ...at, itemIds: ['C', 'V'], purpose: null }));
  for (const leaf of leaves().filter(({ id }) => ['C', 'V'].includes(id))) {
    expect(leaf).not.toHaveProperty('purpose');
    expect(leaf).not.toHaveProperty('sink');
    expect(elevationReducer(state, setCellSink({ ...at, cellId: leaf.id, patch: { width: 30 } }))).toBe(state);
  }
});
