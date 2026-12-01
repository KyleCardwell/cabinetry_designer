import { expect, it } from 'vitest';
import { fixed, room, run, wall } from '../../test/builders.js';
import { DEFAULT_SETTINGS } from '../../elevation/model/constants.js';
import { DOOR_DESIGNS } from '../../elevation/model/doorStyles.js';
import { syncRoom } from '../../elevation/model/room.js';
import { doorOrder } from '../doorOrder.js';

it('uses the design names for unpicked door order profiles (SL4.4)', () => {
  const settings = { ...DEFAULT_SETTINGS, sectionProfiles: [], doorDesigns: [
    { ...DOOR_DESIGNS[0], profileNames: { outside: 'Square - E1', inside: 'Square', flatPanel: 'Flat - P2' } },
    ...DOOR_DESIGNS.slice(1),
  ] };
  const cabinet = { ...fixed('cab', 30), face: { type: 'door', size: null } };
  const r = syncRoom(room({ walls: [wall({ runs: [run({
    width: 30, autoCount: false, items: [cabinet],
    ends: { left: { type: 'none' }, right: { type: 'none' } },
  })] })] }), settings);
  const order = doorOrder(r, settings);
  expect(order.pages).toHaveLength(1);
  expect(order.pages[0].header).toMatchObject({
    edgeProfile: 'SQUARE - E1', insideProfile: 'SQUARE', panelProfile: 'FLAT - P2',
  });
});
