import { describe, expect, it } from 'vitest';
import { fixed, room, run, wall } from '../../test/builders.js';
import { DEFAULT_SETTINGS } from '../../elevation/model/constants.js';
import { shippingList } from '../shippingList.js';

describe('finished box side shipping notes', () => {
  it.each([
    {
      behavior: 'prints the finished right side beside a dishwasher',
      cabinetRun: run({ x: 12, width: 81, autoCount: false, items: [
        { ...fixed('sink', 36), purpose: 'sink' },
        { ...fixed('dishwasher', 24), kind: 'void' }, fixed('cabinet', 15),
      ] }),
      key: 'sink',
      expected: ['fin right (dowel front holes)'],
    },
    {
      behavior: 'prints the finished left side at a free None end',
      cabinetRun: run({ x: 12, width: 18.75, autoCount: false, items: [fixed('cabinet', 18)],
        ends: { left: { type: 'none' }, right: { type: 'end_panel', width: 0.75 } } }),
      key: 'cabinet',
      expected: ['fin left (dowel front holes)'],
    },
    {
      behavior: 'prints the finished top before the combined side finishes',
      cabinetRun: run({ x: 12, width: 18, autoCount: false, items: [
        { ...fixed('cabinet', 18), box: { finTop: true, finLeft: true, finRight: true } },
      ] }),
      key: 'cabinet',
      expected: ['fin top (dowel front holes)', 'fin left & right (dowel front holes)'],
    },
  ])('$behavior (AO2)', ({ cabinetRun, key, expected }) => {
    const cabinetRoom = room({ walls: [wall({ runs: [cabinetRun] })] });
    const row = shippingList(cabinetRoom, DEFAULT_SETTINGS).rows.find((entry) => entry.key === key);
    expect(row.notes.filter((note) => note.startsWith('fin '))).toEqual(expected);
  });
});
