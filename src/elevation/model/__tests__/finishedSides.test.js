import { describe, expect, it } from 'vitest';
import { auto, fixed, room, run, wall } from '../../../test/builders.js';
import { cellPieces } from '../cells.js';
import { DEFAULT_SETTINGS } from '../constants.js';
import { layoutRun } from '../faceLayouts.js';
import { finishedSides } from '../finishedSides.js';
import { gridFromItems } from '../grid.js';

const unfinished = { value: false, source: 'standard' };
const exposed = { value: true, source: 'rule:exposed' };

function finishes(cabinetRun, otherRuns = []) {
  const cabinetWall = wall({ runs: [cabinetRun, ...otherRuns] });
  const cabinetRoom = room({ walls: [cabinetWall] });
  const cells = cellPieces(cabinetRun, layoutRun(cabinetRoom, cabinetWall, cabinetRun, DEFAULT_SETTINGS),
    { room: cabinetRoom, settings: DEFAULT_SETTINGS });
  return new Map(cells.pieces.filter((piece) => piece.kind === 'cabinet').map((piece) => [piece.id,
    finishedSides(cabinetRoom, cabinetWall, cabinetRun, piece, DEFAULT_SETTINGS)]));
}

describe('finished box sides', () => {
  it.each([
    {
      behavior: 'finishes both cabinets beside the dishwasher void',
      cabinetRun: run({ x: 12, width: 81, autoCount: false, items: [
        { ...fixed('sink', 36), purpose: 'sink' },
        { ...fixed('dishwasher', 24), kind: 'void' }, fixed('cabinet', 15),
      ] }),
      expected: [['sink', { left: unfinished, right: exposed }],
        ['cabinet', { left: exposed, right: unfinished }]],
    },
    {
      behavior: 'finishes the free None end beside an end panel',
      cabinetRun: run({ x: 12, width: 18.75, autoCount: false, items: [fixed('cabinet', 18)],
        ends: { left: { type: 'none' }, right: { type: 'end_panel', width: 0.75 } } }),
      expected: [['cabinet', { left: exposed, right: unfinished }]],
    },
    {
      behavior: 'uses a manual unfinished pick at an exposed end',
      cabinetRun: run({ x: 12, width: 18.75, autoCount: false,
        items: [{ ...fixed('cabinet', 18), box: { finLeft: false } }],
        ends: { left: { type: 'none' }, right: { type: 'end_panel', width: 0.75 } } }),
      expected: [['cabinet', { left: { value: false, source: 'manual' }, right: unfinished }]],
    },
    {
      behavior: 'leaves the wall-anchored None end unfinished',
      cabinetRun: run({ x: 0, width: 18.75, autoCount: false, items: [fixed('cabinet', 18)],
        anchors: { left: { to: 'wall', wallId: 'return-wall' }, right: false },
        ends: { left: { type: 'none' }, right: { type: 'end_panel', width: 0.75 } } }),
      expected: [['cabinet', { left: unfinished, right: unfinished }]],
    },
  ])('$behavior (AO2)', ({ cabinetRun, expected }) => {
    expect([...finishes(cabinetRun)]).toEqual(expected);
  });

  it('orders side finishes from manual picks, box sides, rectangle neighbors and free ends (AO2)', () => {
    for (const side of ['left', 'right']) {
      const key = side === 'left' ? 'finLeft' : 'finRight';
      for (const box of [{ [side]: false },
        { [side]: false, [key]: true }, { [side]: false, [key]: false },
        { [key]: true }, { [key]: false }]) {
        const cabinetRun = run({ x: 12, width: 18, autoCount: false,
          items: [{ ...auto('cabinet'), box }],
          ends: { left: { type: 'none' }, right: { type: 'none' } } });
        expect(finishes(cabinetRun).get('cabinet')[side]).toEqual(key in box
          ? { value: box[key], source: 'manual' }
          : { value: false, source: 'rule:no-side' });
      }
    }

    // A shorter neighbor is found by rectangle contact even when another row sorts between them.
    for (const kind of ['void', 'cabinet', 'panel', 'filler']) {
      const nested = gridFromItems('stack', [{ ...auto('neighbor'), kind },
        { ...auto('bottom'), kind: kind === 'void' ? 'cabinet' : 'void' }]);
      nested.cols = [{ id: 'stack:col', size: null, sizeMode: 'auto' }];
      nested.rows = [{ id: 'stack:top', size: null, sizeMode: 'auto' },
        { id: 'stack:bottom', size: null, sizeMode: 'auto' }];
      nested.cells = nested.cells.map((cell, index) => ({ ...cell, col: 0, row: index }));
      const cabinetRun = run({ x: 12, width: 36, autoCount: false,
        items: [auto('cabinet'), { ...auto('stack'), grid: nested }],
        ends: { left: { type: 'none' }, right: { type: 'none' } } });
      // Any solid contact blocks the side, including a cabinet beneath a void.
      expect(finishes(cabinetRun).get('cabinet').right).toEqual(unfinished);
      const top = nested.cells[0].node;
      if (kind === 'void') {
        nested.cells[1].node = { ...top, id: 'bottom-void', kind: 'void' };
        expect(finishes(cabinetRun).get('cabinet').right).toEqual(exposed);
      }
    }

    const free = run({ x: 30, width: 18, autoCount: false, items: [auto('cabinet')],
      ends: { left: { type: 'none' }, right: { type: 'none' } } });
    for (const anchors of [
      { left: true, right: true },
      { left: { to: 'run', runId: 'other' }, right: { to: 'run', runId: 'other' } },
    ]) {
      expect(finishes({ ...free, anchors }).get('cabinet')).toEqual({ left: unfinished, right: unfinished });
    }
    const beside = run({ id: 'other', x: 12, width: 18 });
    expect(finishes(free, [beside]).get('cabinet')).toEqual({ left: unfinished, right: exposed });
    expect(finishes(free, [{ ...beside, wallSide: 'back' }]).get('cabinet'))
      .toEqual({ left: exposed, right: exposed });
    expect(finishes({ ...free, _frame: { bead: 0.25 } }).get('cabinet'))
      .toEqual({ left: exposed, right: exposed });
  });
});
