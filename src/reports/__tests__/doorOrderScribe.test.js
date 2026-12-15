import { expect, it } from 'vitest';
import { auto, room, run, wall } from '../../test/builders.js';
import { DEFAULT_SETTINGS } from '../../elevation/model/constants.js';
import { DEFAULT_DOOR_STYLE, DOOR_DESIGNS } from '../../elevation/model/doorStyles.js';
import { doorLines } from '../../elevation/model/items/doorLines.js';
import { syncRoom } from '../../elevation/model/room.js';
import { doorOrder } from '../doorOrder.js';

const settings = { ...DEFAULT_SETTINGS, doorDesigns: DOOR_DESIGNS, scribe: 0.5, runFlex: 0 };

it.each([
  { end: 'left', size: '25 3/8 x 35', stile: '3 1/2" LS' },
  { end: 'right', size: '25 3/8 x 35', stile: '3 1/2" RS' },
  { end: 'left', typed: 4, size: '25 3/8 x 35', stile: '4 1/2" LS' },
  { end: 'left', angled: true, size: '26 3/16 x 35', stile: '4 5/16" LS' },
])('orders $end end panels with their scribed edge members, typed=$typed angled=$angled (RP3)',
  ({ end, typed, angled, size, stile }) => {
    const input = room({ walls: [wall({ thickness: angled ? 0 : 4.5, runs: [run({
      x: 10, width: 36, z: 0, height: 34.5, items: [auto('cab')],
      ends: { left: { type: 'none' }, right: { type: 'none' },
        [end]: { type: 'end_panel', ...(typed ? { sizes: { stiles: { left: typed } } } : {}) } },
    })] }), ...(angled ? [wall({ id: 'angled', x1: 0, y1: -10.8125, x2: 144, y2: 133.1875 })] : [])] });
    const synced = syncRoom(input, settings);
    const panel = doorOrder(synced, settings).pages.flatMap(({ sections }) => sections)
      .flatMap(({ lines }) => lines).find(({ notes }) => notes.startsWith('do not sand edges'));
    expect(panel).toMatchObject({ size, notes: `do not sand edges - 3 1/2" BR - ${stile}` });
  });

it.each(['default', 'sheet'])('orders a short %s panel by size alone or omits sheet (RP3)', (styleId) => {
  const synced = syncRoom(room({ walls: [wall({ runs: [run({
    x: 10, width: 36, z: 0, height: 4.5, items: [auto('cab')],
    ends: { left: { type: 'end_panel', styleId }, right: { type: 'none' } },
  })] })] }), settings);
  const panels = doorLines(synced, settings).items.filter(({ kind }) => kind !== 'face');
  if (styleId === 'sheet') expect(panels).toEqual([]);
  else expect(panels).toMatchObject([{ width: 25.375, height: 5, type: 'slab',
    sizes: { construction: 'slab', slab: 'rule' }, notes: ['do not sand edges'] }]);
});

it('adds construction offsets on scribed slab panels picked to a vendor (MT5)', () => {
  const s = { ...settings, teamDoorStyle: { ...DEFAULT_DOOR_STYLE, designId: 'slab',
    appliedMoldings: [{ profileId: null, offset: 2 }] } };
  const synced = syncRoom(room({ reportParts: { 'run-1:right': { vendorId: 'stillwater' } },
    walls: [wall({ runs: [run({
    x: 10, width: 36, z: 0, height: 34.5, items: [auto('cab')],
    ends: { left: { type: 'none' }, right: { type: 'end_panel' } },
  })] })] }), s);
  expect(doorLines(synced, s).items.find(({ kind }) => kind === 'endPanel')).toMatchObject({
    width: 25.375, height: 35, notes: ['do not sand edges'],
    sizes: { moldings: [{ index: 0, offsets: { left: 2, right: 2.5, top: 2, bottom: 2.5 } }] },
  });
});
