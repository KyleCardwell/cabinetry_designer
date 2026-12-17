// Packet order also controls the merged PDF. Unbuilt reports slot in without changing the packets.
export const PACKETS = [
  { id: 'master', name: 'Master', label: 'MASTER COPY', reports: ['shipping_list', 'cabinet_order', 'door_check_in', 'door_order', 'probox_order', 'shop_drawings'] },
  { id: 'shop', name: 'Shop', label: 'SHOP COPY', reports: ['shipping_list', 'cabinet_order', 'door_check_in', 'door_order', 'probox_order', 'shop_drawings'] },
  { id: 'install', name: 'Install', label: 'INSTALL COPY', reports: ['shipping_list', 'shop_drawings'] },
  { id: 'nike', name: 'Nike', label: 'NIKE COPY', reports: ['shipping_list', 'door_check_in', 'probox_order', 'shop_drawings'] },
  { id: 'cabinet_order', name: 'Cabinet Order', label: null, reports: ['cabinet_order', 'door_check_in', 'shop_drawings'] },
  { id: 'door_order', name: 'Door Order', label: null, reports: ['door_order', 'door_spec'] },
  { id: 'drawer_order', name: 'Drawer Order', label: null, reports: ['probox_order'] },
  { id: 'single', name: null, label: null, reports: ['shipping_list', 'cabinet_order', 'door_check_in', 'door_order', 'door_spec', 'probox_order', 'shop_drawings'] },
];

/** The selected packets that get this report, in packet order. */
export function packetsFor(reportId, packetIds, { drawerDrawings = false } = {}) {
  return PACKETS.filter(({ id, reports }) => packetIds.includes(id)
    && (reports.includes(reportId) || (id === 'drawer_order' && reportId === 'shop_drawings' && drawerDrawings)))
    .map(({ id }) => id);
}
