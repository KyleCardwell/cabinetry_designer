import { expect, it } from 'vitest';
import { PACKETS, packetsFor } from '../copies.js';

it('selects drawings and vendor reports in packet order with optional drawer drawings (SR6)', () => {
  const ids = PACKETS.filter(({ name }) => name !== null).map(({ id }) => id).reverse();
  expect(packetsFor('shop_drawings', ids)).toEqual(['master', 'shop', 'install', 'nike', 'cabinet_order']);
  expect(packetsFor('shop_drawings', ids, { drawerDrawings: true }))
    .toEqual(['master', 'shop', 'install', 'nike', 'cabinet_order', 'drawer_order']);
  expect(packetsFor('door_order', ids)).toEqual(['master', 'shop', 'door_order']);
  expect(packetsFor('door_spec', ids)).toEqual(['door_order']);
  expect(packetsFor('probox_order', ['single'])).toEqual(['single']);
});
