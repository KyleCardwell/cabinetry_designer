import { useState } from 'react';
import { useSelector } from 'react-redux';
import { selectSettings } from '../elevation/store/selectors.js';
import { drawingRevision } from '../elevation/model/roomVersions.js';
import { COPIES, copiesFor } from './copies.js';
import { reportHeader } from './header.js';
import { doorOrder } from './doorOrder.js';
import { doorOrderDocument, doorOrderFileName } from './doorOrderPdf.js';
import { shippingList } from './shippingList.js';
import { shippingListDocument, shippingListFileName } from './shippingListPdf.js';
import { proBoxOrder } from './proBoxOrder.js';
import { proBoxOrderDocument, proBoxOrderFileName } from './proBoxOrderPdf.js';
import { mergePdfs, pdfBytes, splitPdf, warningMessage } from './pdf.js';
import { shopDrawingsFileName, shopDrawingsPayload } from './shopDrawings.js';
import { reportFileName } from './pdfParts.js';
import { drawingErrorMessage, requestShopDrawings, saveBlob } from '../api/drawings.js';

const copiesKey = 'ff.reportCopies';
const reportsKey = 'ff.reports';
// Packet order (Kyle 2026-12-10): Main first, then cabinet order and door check-in (when built), doors, drawers,
// drawings.
const REPORTS = [
  { id: 'shipping_list', label: 'Main Shipping List' },
  { id: 'door_order', label: 'Door Order Form' },
  { id: 'probox_order', label: 'ProBox Drawer Box Order' },
  { id: 'shop_drawings', label: 'Shop Drawings' },
];

function savedReports() {
  try {
    const saved = JSON.parse(localStorage.getItem(reportsKey));
    if (Array.isArray(saved) && saved.every((id) => REPORTS.some((report) => report.id === id))) {
      return REPORTS.filter(({ id }) => saved.includes(id)).map(({ id }) => id);
    }
  } catch { /* Storage may be unavailable; use the first-open defaults. */ }
  return REPORTS.map(({ id }) => id);
}

function savedCopies() {
  try {
    const saved = JSON.parse(localStorage.getItem(copiesKey));
    if (Array.isArray(saved) && saved.every((id) => COPIES.some((copy) => copy.id === id))) {
      return COPIES.filter(({ id }) => saved.includes(id)).map(({ id }) => id);
    }
  } catch { /* Storage may be unavailable; use the first-open defaults. */ }
  return COPIES.map(({ id }) => id);
}

export default function ReportsDialog({ onClose }) {
  const { rooms, activeRoomId, source, cloud } = useSelector((state) => state.elevation);
  const settings = useSelector(selectSettings);
  const shop = useSelector((state) => state.elevation.settings);
  const room = rooms.find((candidate) => candidate.id === activeRoomId) ?? null;
  const [selected, setSelected] = useState(savedReports);
  const [copies, setCopies] = useState(savedCopies);
  const [building, setBuilding] = useState(false);
  const [error, setError] = useState(null);
  const [warnings, setWarnings] = useState([]);
  // None or all checked = every report the picked copies get, skipped ones unmentioned (Kyle 2026-12-10, SR1).
  const pickAll = selected.length === 0 || selected.length === REPORTS.length;
  const canDownload = Boolean(room && copies.length && !building);

  function toggleReport(id, checked) {
    const next = REPORTS.filter((report) => report.id === id ? checked : selected.includes(report.id)).map((report) => report.id);
    setSelected(next);
    try { localStorage.setItem(reportsKey, JSON.stringify(next)); }
    catch { /* Keep the dialog usable when browser storage is blocked. */ }
  }

  function toggleCopy(id, checked) {
    const next = COPIES.filter((copy) => copy.id === id ? checked : copies.includes(copy.id)).map((copy) => copy.id);
    setCopies(next);
    try { localStorage.setItem(copiesKey, JSON.stringify(next)); }
    catch { /* Keep the dialog usable when browser storage is blocked. */ }
  }

  async function download(event) {
    event.preventDefault();
    if (!canDownload) return;
    setBuilding(true);
    setError(null);
    setWarnings([]);
    const messages = [];
    const reportWarnings = [];
    try {
      const header = reportHeader({ project: cloud?.project, room, settings, revision: drawingRevision(source, cloud?.room) });
      const reportCopies = (id, label) => {
        if (!pickAll && !selected.includes(id)) return [];
        const ids = copiesFor(id, copies);
        if (!ids.length && !pickAll) messages.push(`${label}: none of the picked copies get it.`);
        return ids;
      };
      // Each built report: its copies, a one-copy definition or bytes, and its own file name.
      const built = [];
      const shippingCopies = reportCopies('shipping_list', 'Main Shipping List');
      if (shippingCopies.length) {
        const list = shippingList(room, settings, shop);
        reportWarnings.push(...list.warnings);
        if (!list.rows.some((row) => row.kind !== 'adjustable_shelves')) messages.push('No parts in this room.');
        else built.push({ copies: shippingCopies, document: (copy) => shippingListDocument(list, header, [copy]),
          fileName: shippingListFileName(header, room.name) });
      }
      const doorCopies = reportCopies('door_order', 'Door Order Form');
      if (doorCopies.length) {
        const order = doorOrder(room, settings);
        reportWarnings.push(...order.warnings);
        if (!order.pages.length) messages.push('No doors, drawer fronts or panels in this room.');
        else built.push({ copies: doorCopies, document: (copy) => doorOrderDocument(order, header, [copy]),
          fileName: doorOrderFileName(header, room.name) });
      }
      const proBoxCopies = reportCopies('probox_order', 'ProBox Drawer Box Order');
      if (proBoxCopies.length) {
        const order = proBoxOrder(room, settings, header);
        reportWarnings.push(...order.warnings);
        if (!order.lines.length) messages.push('No drawer boxes or roll-outs in this room.');
        else built.push({ copies: proBoxCopies, document: (copy) => proBoxOrderDocument(order, header, [copy]),
          fileName: proBoxOrderFileName(header, room.name) });
      }
      const drawingCopies = reportCopies('shop_drawings', 'Shop Drawings');
      if (drawingCopies.length) {
        const payload = shopDrawingsPayload(room, settings, header, drawingCopies);
        if (!payload.elevations.length) messages.push('Shop Drawings: no elevations in this room.');
        else {
          try {
            const { blob, pages, notes } = await requestShopDrawings(payload);
            reportWarnings.push(...notes);
            const bytes = new Uint8Array(await blob.arrayBuffer());
            built.push({ copies: drawingCopies,
              bytes: (copy) => splitPdf(bytes, drawingCopies.indexOf(copy) * pages, pages),
              fileName: shopDrawingsFileName(header, room.name) });
          } catch (error) {
            messages.push(`Shop Drawings: ${await drawingErrorMessage(error)}`);
          }
        }
      }
      // One PDF, grouped by copy (each copy's packet together, reports in packet order).
      const parts = [];
      for (const { id } of COPIES) {
        for (const report of built) if (report.copies.includes(id)) {
          parts.push(await (report.bytes ? report.bytes(id) : pdfBytes(report.document(id))));
        }
      }
      if (parts.length) {
        const fileName = built.length === 1 ? built[0].fileName : reportFileName(header, room.name, 'Reports');
        saveBlob(new Blob([await mergePdfs(parts)], { type: 'application/pdf' }), fileName);
      }
    } catch (failure) {
      messages.push(failure.message || String(failure));
    } finally {
      setError(messages.join(' ') || null);
      setWarnings(reportWarnings);
      setBuilding(false);
    }
  }

  return <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
    onKeyDown={(event) => event.stopPropagation()}>
    <section role="dialog" aria-modal="true" aria-labelledby="reports-title" className="max-h-full w-full max-w-lg space-y-4 overflow-y-auto rounded border border-gray-700 bg-gray-800 p-6 text-gray-100">
      <h2 id="reports-title" className="text-lg font-semibold">Reports</h2>
      <form onSubmit={download} className="space-y-4">
        <fieldset disabled={building} className="space-y-2">
          <legend className="mb-2 font-medium">Reports</legend>
          <p className="text-sm text-gray-400">None or all checked: every report the picked copies get.</p>
          {REPORTS.map(({ id, label }, index) => <label key={id} className="flex items-center gap-2">
            <input type="checkbox" autoFocus={index === 0} checked={selected.includes(id)} onChange={(event) => toggleReport(id, event.target.checked)} />
            {label}
          </label>)}
        </fieldset>
        <fieldset disabled={building} className="space-y-2">
          <legend className="mb-2 font-medium">Copies</legend>
          {COPIES.map(({ id }) => <label key={id} className="flex items-center gap-2">
            <input type="checkbox" checked={copies.includes(id)} onChange={(event) => toggleCopy(id, event.target.checked)} />
            {id[0].toUpperCase() + id.slice(1)}
          </label>)}
        </fieldset>
        <div className="flex gap-3">
          <button type="submit" disabled={!canDownload} className="rounded bg-blue-600 px-3 py-2 disabled:opacity-50">{building ? 'Building…' : 'Download'}</button>
          <button type="button" disabled={building} onClick={onClose} className="rounded border border-gray-600 px-3 py-2 disabled:opacity-50">Cancel</button>
        </div>
        {warnings.length > 0 && <ul className="space-y-1 text-sm text-amber-300">
          {warnings.map((warning, index) => <li key={index}>{warningMessage(warning)}</li>)}
        </ul>}
        {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
      </form>
    </section>
  </div>;
}
