import { expect, it } from 'vitest';
import { auto, opening, room, run, wall } from '../../test/builders.js';
import { DEFAULT_SETTINGS } from '../../elevation/model/constants.js';
import { E, Sf, fourEndLegs, legShape, noEnds } from '../../elevation/model/__tests__/fixtures/legs.js';
import { syncRoom } from '../../elevation/model/room.js';
import { formatSize } from '../../elevation/model/items/format.js';
import { shippingList } from '../shippingList.js';

const settings = { ...DEFAULT_SETTINGS, scribe: 0.5, shapes: [legShape()] };

it.each([
  { name: 'includes wall, floor and soffit scribe in end panel sizes', cases: [
    { input: room({ walls: [wall({ runs: [run({ x: 10, width: 36, z: 0, height: 34.5,
      ends: { left: { type: 'end_panel' }, right: { type: 'none' } }, items: [auto('cab')] })] })] }),
    key: 'run-1:left', before: [24.875, 34.5, 0.8125], after: [25.375, 35, 0.8125] },
    { input: room({ walls: [wall({ soffits: [{ id: 'soffit', x: 0, width: 144, depth: 14, bottom: 84 }],
      runs: [run({ x: 10, width: 36, cabinetTypeId: 2, depth: 12, z: 54, height: 30,
        ends: { left: { type: 'end_panel' }, right: { type: 'none' } }, items: [auto('cab')] })] })] }),
    key: 'run-1:left', before: [12.875, 30, 0.8125], after: [13.375, 30.5, 0.8125] },
  ] },
  { name: 'sizes fillers at a side wall and across intentional clearances', cases: [
    ...[0, 0.25].map((gap) => ({ input: room({ walls: [wall({ x2: 120, runs: [run({ x: 10, width: 110 - gap,
      autoCount: false, ends: { left: { type: 'none' }, right: { type: 'filler', width: 3 } }, items: [auto('cab')] })] }),
    wall({ id: 'side', x1: 120, x2: 120, y2: 100 })] }),
    key: 'run-1:right', before: [3, 30.5, 3.1875], after: [gap ? 3 : 3.5, 30.5, 3.1875] })),
    { input: room({ walls: [wall({ openings: [opening({ offset: 60, width: 36 })],
      runs: [run({ x: 10, width: 46.75, autoCount: false,
        ends: { left: { type: 'none' }, right: { type: 'filler', width: 3 } }, items: [auto('cab')] })] })] }),
    key: 'run-1:right', before: [3, 30.5, 3.1875], after: [3, 30.5, 3.1875] },
  ] },
  { name: 'includes floor scribe in a free island wall end panel', cases: [
    { input: room({ walls: [wall({ thickness: 0, endPanels: { start: { width: 25 }, end: null },
      runs: [run({ x: 0, width: 36, z: 0, height: 34.5, anchors: { left: true, right: false },
        ends: noEnds, items: [auto('cab')] })] })] }),
    key: 'wall-1:endPanel:start', before: [25, 34.5, 0.8125], after: [25, 35, 0.8125] },
  ] },
  { name: 'adds floor height to legs and their fills while excluding feet', cases: [
    ...['full', 'feet'].map((height) => ({ input: room({ walls: [wall({ runs: [run({ x: 0, width: 36,
      ends: noEnds, items: [auto('cab')], endLegs: { left: { legs: 'both', front: { ...Sf, height },
        back: { ...Sf, y: 0, height } }, right: { legs: 'none' } } })] })] }),
    key: 'run-1:endleg:left-back', before: [3.5, 34.5, 3.5], after: [3.5, height === 'feet' ? 34.5 : 35, 3.5] })),
    { input: room({ walls: [wall({ runs: [run({ x: 10, width: 36, z: 0, height: 34.5, ends: noEnds,
      items: [auto('cab')], endLegs: { left: { legs: 'front', front: Sf, fit: 'behind' },
        right: { legs: 'front', front: Sf } } })] })] }),
    key: 'run-1:endleg:left-front:fill', before: [3.5, 34.5, 3.1875], after: [3.5, 35, 3.1875] },
    ...[undefined, 'both'].map((returns) => ({ input: room({ walls: [wall({ runs: [run({ x: 10, width: 36,
      ends: noEnds, items: [auto('cab')], endLegs: { ...fourEndLegs, left: { ...E, fit: 'between', panel: { returns } } } })] })] }),
    key: 'run-1:endleg:left-front:fill', before: [18.375, 34.5, returns ? 4.5 : 0.8125],
    after: [18.375, 35, returns ? 4.5 : 0.8125] })),
  ] },
])('$name (RP3)', ({ cases }) => {
  for (const { input, key, before, after } of cases) {
    const synced = syncRoom(input, settings);
    expect(shippingList(synced, { ...settings, scribe: 0 }).rows.find((row) => row.key === key)?.size, key)
      .toBe(formatSize(...before));
    expect(shippingList(synced, settings).rows.find((row) => row.key === key)?.size, key).toBe(formatSize(...after));
  }
});
