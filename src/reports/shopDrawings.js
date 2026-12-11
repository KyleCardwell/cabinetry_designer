import { sheetSpec, toDrawingPayload } from '../elevation/model/drawingPayload.js';
import { COPIES, copiesFor } from './copies.js';
import { reportFileName } from './pdfParts.js';

/** Shop sheets always use the half-inch drawing scale, with labels in packet copy order. */
export function shopDrawingsPayload(room, settings, header, copyIds) {
  const shopSettings = { ...settings, plotScale: 24 };
  const copies = copiesFor('shop_drawings', copyIds);
  return {
    ...toDrawingPayload(room, shopSettings, { revision: header.revision }),
    shopDrawings: {
      job: header.job.toUpperCase(),
      room: header.room,
      revision: header.revision || null,
      copies: COPIES.filter(({ id }) => copies.includes(id)).map(({ label }) => label),
      spec: sheetSpec(room, shopSettings),
    },
  };
}

export function shopDrawingsFileName(header, roomName) {
  return reportFileName(header, roomName, 'Shop Drawings');
}
