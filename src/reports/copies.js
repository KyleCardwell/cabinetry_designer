// Which reports each copy gets (SR1, Kyle 2026-12-10). Ids of reports not built yet are listed so they slot in.
export const COPIES = [
  { id: 'master', label: 'MASTER COPY', reports: ['shipping_list', 'door_order', 'probox_order', 'shop_drawings', 'cabinet_order', 'door_check_in'] },
  { id: 'shop', label: 'SHOP COPY', reports: ['shipping_list', 'door_order', 'probox_order', 'shop_drawings', 'cabinet_order', 'door_check_in'] },
  { id: 'install', label: 'INSTALL COPY', reports: ['shipping_list', 'shop_drawings'] },
  { id: 'nike', label: 'NIKE COPY', reports: ['shipping_list', 'probox_order', 'shop_drawings', 'door_check_in'] },
  { id: 'order', label: null, reports: ['door_order', 'probox_order', 'cabinet_order'] },
];

/** The picked copies that get this report, in COPIES order. */
export function copiesFor(reportId, copyIds) {
  return COPIES.filter(({ id, reports }) => copyIds.includes(id) && reports.includes(reportId)).map(({ id }) => id);
}
