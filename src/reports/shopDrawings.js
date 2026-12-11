import { sheetSpec, toDrawingPayload } from '../elevation/model/drawingPayload.js';
import { PACKETS } from './copies.js';
import { reportFileName } from './pdfParts.js';

/** Shop sheets always use the half-inch drawing scale, with labels in packet copy order. */
export function shopDrawingsPayload(room, settings, header, packetIds, { doorSpec = false } = {}) {
  const shopSettings = { ...settings, plotScale: 24 };
  const spec = sheetSpec(room, shopSettings);
  return {
    ...toDrawingPayload(room, shopSettings, { revision: header.revision }),
    shopDrawings: {
      job: header.job.toUpperCase(),
      room: header.room,
      revision: header.revision || null,
      copies: PACKETS.filter(({ id }) => packetIds.includes(id)).map(({ label }) => label),
      spec: doorSpec ? { ...spec, details: [] } : spec,
      ...(doorSpec ? { views: false } : {}),
    },
  };
}

export function shopDrawingsFileName(header, roomName) {
  return reportFileName(header, roomName, 'Shop Drawings');
}

export function doorSpecFileName(header, roomName) {
  return reportFileName(header, roomName, 'Door Spec Page');
}
