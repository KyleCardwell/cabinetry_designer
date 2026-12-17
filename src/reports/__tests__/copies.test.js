import { expect, it } from 'vitest';
import { PACKETS, packetsFor } from '../copies.js';

it('selects check-in, drawings and vendor reports in packet order (DC1)', () => {
  const ids = PACKETS.filter(({ name }) => name !== null).map(({ id }) => id).reverse();
  expect(packetsFor('shop_drawings', ids)).toEqual(['master', 'shop', 'install', 'nike', 'cabinet_order']);
  expect(packetsFor('shop_drawings', ids, { drawerDrawings: true }))
    .toEqual(['master', 'shop', 'install', 'nike', 'cabinet_order', 'drawer_order']);
  expect(packetsFor('door_order', ids)).toEqual(['master', 'shop', 'door_order']);
  expect(packetsFor('door_spec', ids)).toEqual(['door_order']);
  expect(packetsFor('door_check_in', ids)).toEqual(['master', 'shop', 'nike', 'cabinet_order']);
  expect(PACKETS.find(({ id }) => id === 'cabinet_order').reports)
    .toEqual(['cabinet_order', 'door_check_in', 'shop_drawings']);
  expect(packetsFor('probox_order', ['single'])).toEqual(['single']);
});
