import { useState } from 'react';
import { useSelector } from 'react-redux';
import { selectSettings } from '../elevation/store/selectors.js';
import { drawingRevision } from '../elevation/model/roomVersions.js';
import { reportTitle } from '../elevation/model/vendors.js';
import { PACKETS, packetsFor } from './copies.js';
import { reportHeader } from './header.js';
import { doorOrder } from './doorOrder.js';
import { doorOrderDocument, doorOrderFileName } from './doorOrderPdf.js';
import { doorCheckIn } from './doorCheckIn.js';
import { doorCheckInDocument, doorCheckInFileName } from './doorCheckInPdf.js';
import { shippingList } from './shippingList.js';
import { shippingListDocument, shippingListFileName } from './shippingListPdf.js';
import { proBoxOrder } from './proBoxOrder.js';
import { proBoxOrderDocument, proBoxOrderFileName } from './proBoxOrderPdf.js';
import { alphaOrder } from './alphaOrder.js';
import { alphaOrderDocument, alphaOrderFileName } from './alphaOrderPdf.js';
import { mergePdfs, pdfBytes, splitPdf, warningMessage } from './pdf.js';
import { doorSpecFileName, shopDrawingsFileName, shopDrawingsPayload } from './shopDrawings.js';
import { reportFileName } from './pdfParts.js';
import { drawingErrorMessage, requestShopDrawings, saveBlob } from '../api/drawings.js';

const modeKey = 'ff.reportMode';
const packetsKey = 'ff.reportPackets';
const reportsKey = 'ff.individualReports';
const drawerDrawingsKey = 'ff.drawerOrderDrawings';
const visiblePackets = PACKETS.filter(({ name }) => name !== null);
const REPORTS = [
  { id: 'shipping_list', label: 'Main Shipping List' },
  { id: 'door_check_in', label: 'Door Check-In' },
  { id: 'cabinet_order', form: 'cabinetOrder', order: true },
  { id: 'door_order', label: 'Door Order Form', order: true },
  { id: 'door_spec', label: 'Door Spec Page', order: true },
  { id: 'probox_order', form: 'drawerBoxOrder', order: true },
  { id: 'shop_drawings', label: 'Shop Drawings' },
];
// Copy packets carry a printed label; order packets (no label) go to vendors.
const isOrderPacket = (packet) => packet.label === null;
const columnClass = 'space-y-2';
const ordersColumnClass = 'space-y-2 border-l border-gray-600 pl-4';
const headingClass = 'text-sm text-gray-400';

function savedValue(key) {
  try { return localStorage.getItem(key); }
  catch { return null; }
}

function saveValue(key, value) {
  try { localStorage.setItem(key, value); }
  catch { /* Keep the dialog usable when browser storage is blocked. */ }
}

function savedSelection(key, choices, fallback) {
  try {
    const saved = JSON.parse(savedValue(key));
    if (Array.isArray(saved) && saved.every((id) => choices.some((choice) => choice.id === id))) {
      return choices.filter(({ id }) => saved.includes(id)).map(({ id }) => id);
    }
  } catch { /* Use the first-open defaults. */ }
  return fallback;
}

export default function ReportsDialog({ onClose }) {
  const { rooms, activeRoomId, source, cloud } = useSelector((state) => state.elevation);
  const settings = useSelector(selectSettings);
  const shop = useSelector((state) => state.elevation.settings);
  const room = rooms.find((candidate) => candidate.id === activeRoomId) ?? null;
  const [mode, setMode] = useState(() => savedValue(modeKey) === 'individual' ? 'individual' : 'packets');
  const [selected, setSelected] = useState(() => savedSelection(reportsKey, REPORTS, []));
  const [packets, setPackets] = useState(() => savedSelection(packetsKey, visiblePackets, ['master', 'shop', 'install', 'nike']));
  const [drawerDrawings, setDrawerDrawings] = useState(() => savedValue(drawerDrawingsKey) === 'true');
  const [building, setBuilding] = useState(false);
  const [error, setError] = useState(null);
  const [warnings, setWarnings] = useState([]);
  const canDownload = Boolean(room && !building && (mode === 'packets' ? packets.length : selected.length));

  function changeMode(next) {
    setMode(next);
    saveValue(modeKey, next);
  }

  function toggleReport(id, checked) {
    const next = REPORTS.filter((report) => report.id === id ? checked : selected.includes(report.id)).map(({ id }) => id);
    setSelected(next);
    saveValue(reportsKey, JSON.stringify(next));
  }

  function changePackets(next) {
    setPackets(next);
    saveValue(packetsKey, JSON.stringify(next));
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
      reportWarnings.push(...header.warnings);
      const reportPackets = (id) => mode === 'individual'
        ? (selected.includes(id) ? ['single'] : []) : packetsFor(id, packets, { drawerDrawings });
      // Each report is built once, then printed within each destination's ordered packet.
      const built = new Map();
      const shippingPackets = reportPackets('shipping_list');
      if (shippingPackets.length) {
        const list = shippingList(room, settings, shop);
        reportWarnings.push(...list.warnings);
        if (!list.rows.some((row) => row.kind !== 'adjustable_shelves')) messages.push('No parts in this room.');
        else built.set('shipping_list', { document: (packet) => shippingListDocument(list, header, [packet]),
          fileName: shippingListFileName(header, room.name) });
      }
      const cabinetPackets = reportPackets('cabinet_order');
      if (cabinetPackets.length) {
        const order = alphaOrder(room, settings, header);
        reportWarnings.push(...order.warnings);
        if (!order.lines.length) messages.push('No cabinets to order in this room.');
        else built.set('cabinet_order', { document: (packet) => alphaOrderDocument(order, header, [packet]),
          fileName: alphaOrderFileName(header, room.name, settings.vendors) });
      }
      const checkInPackets = reportPackets('door_check_in');
      if (checkInPackets.length) {
        const checkIn = doorCheckIn(room, settings);
        reportWarnings.push(...checkIn.warnings);
        if (!checkIn.pages.length) messages.push('No doors or panels to check in for this room.');
        else built.set('door_check_in', { document: (packet) => doorCheckInDocument(checkIn, header, [packet]),
          fileName: doorCheckInFileName(header, room.name) });
      }
      const doorPackets = reportPackets('door_order');
      if (doorPackets.length) {
        const order = doorOrder(room, settings);
        reportWarnings.push(...order.warnings);
        if (!order.pages.length) messages.push('No doors, drawer fronts or panels on the door order for this room.');
        else built.set('door_order', { document: (packet) => doorOrderDocument(order, header, [packet]),
          fileName: doorOrderFileName(header, room.name) });
      }
      const proBoxPackets = reportPackets('probox_order');
      if (proBoxPackets.length) {
        const order = proBoxOrder(room, settings, header);
        reportWarnings.push(...order.warnings);
        if (!order.lines.length) messages.push('No drawer boxes or roll-outs in this room.');
        else built.set('probox_order', { document: (packet) => proBoxOrderDocument(order, header, [packet]),
          fileName: proBoxOrderFileName(header, room.name, settings.vendors) });
      }
      for (const id of ['shop_drawings', 'door_spec']) {
        const drawingPackets = reportPackets(id);
        if (!drawingPackets.length) continue;
        const doorSpec = id === 'door_spec';
        const label = doorSpec ? 'Door Spec Page' : 'Shop Drawings';
        const payload = shopDrawingsPayload(room, settings, header, drawingPackets, { doorSpec });
        if (doorSpec && !payload.shopDrawings.spec.doorDetail.length) messages.push('Door Spec Page: no doors in this room.');
        else if (!doorSpec && !payload.elevations.length) messages.push('Shop Drawings: no elevations in this room.');
        else {
          try {
            const { blob, pages, notes } = await requestShopDrawings(payload);
            reportWarnings.push(...notes);
            const bytes = new Uint8Array(await blob.arrayBuffer());
            built.set(id, { bytes: (packet) => splitPdf(bytes, drawingPackets.indexOf(packet) * pages, pages),
              fileName: (doorSpec ? doorSpecFileName : shopDrawingsFileName)(header, room.name) });
          } catch (error) {
            messages.push(`${label}: ${await drawingErrorMessage(error)}`);
          }
        }
      }
      const destinations = mode === 'packets'
        ? visiblePackets.filter(({ id }) => packets.includes(id)).map((packet) => ({ ...packet,
          reports: packet.id === 'drawer_order' && drawerDrawings ? [...packet.reports, 'shop_drawings'] : packet.reports }))
        : [{ id: 'single', reports: REPORTS.filter(({ id }) => selected.includes(id)).map(({ id }) => id) }];
      const parts = [];
      for (const packet of destinations) {
        for (const id of packet.reports) {
          const report = built.get(id);
          if (report) parts.push(await (report.bytes ? report.bytes(packet.id) : pdfBytes(report.document(packet.id))));
        }
      }
      if (parts.length) {
        const fileName = mode === 'packets' && destinations.length === 1
          ? reportFileName(header, room.name, `${destinations[0].name} Packet`)
          : built.size === 1 ? [...built.values()][0].fileName : reportFileName(header, room.name, 'Reports');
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
        <fieldset disabled={building} className="flex gap-4">
          <legend className="mb-2 font-medium">Mode</legend>
          {['packets', 'individual'].map((id) => <label key={id} className="flex items-center gap-2">
            <input type="radio" name="report-mode" value={id} checked={mode === id} onChange={() => changeMode(id)} />
            {id === 'packets' ? 'Packets' : 'Individual'}
          </label>)}
        </fieldset>
        {mode === 'packets' ? <fieldset disabled={building} className="space-y-2">
          <legend className="mb-2 font-medium">Packets</legend>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={packets.length === visiblePackets.length}
              onChange={(event) => changePackets(event.target.checked ? visiblePackets.map(({ id }) => id) : [])} />
            All packets
          </label>
          <div className="grid grid-cols-2 gap-4">
            {[false, true].map((orders) => <div key={orders ? 'orders' : 'copies'} className={orders ? ordersColumnClass : columnClass}>
              <p className={headingClass}>{orders ? 'Orders' : 'Copies'}</p>
              {visiblePackets.filter((packet) => isOrderPacket(packet) === orders).map(({ id, name }) => <label key={id} className="flex items-center gap-2">
                <input type="checkbox" checked={packets.includes(id)} onChange={(event) => changePackets(
                  visiblePackets.filter((packet) => packet.id === id ? event.target.checked : packets.includes(packet.id)).map((packet) => packet.id),
                )} />
                {orders ? name.replace(/ Order$/, '') : name}
              </label>)}
              {orders && <label className="ml-6 flex items-center gap-2 text-sm">
                <input type="checkbox" disabled={!packets.includes('drawer_order')} checked={drawerDrawings} onChange={(event) => {
                  setDrawerDrawings(event.target.checked);
                  saveValue(drawerDrawingsKey, JSON.stringify(event.target.checked));
                }} />
                Include shop drawings
              </label>}
            </div>)}
          </div>
        </fieldset> : <fieldset disabled={building} className="space-y-2">
          <legend className="mb-2 font-medium">Individual reports</legend>
          <div className="grid grid-cols-2 gap-4">
            {[false, true].map((orders) => <div key={orders ? 'orders' : 'job'} className={orders ? ordersColumnClass : columnClass}>
              <p className={headingClass}>{orders ? 'Orders' : 'Job'}</p>
              {REPORTS.filter((report) => Boolean(report.order) === orders).map(({ id, label, form }) => <label key={id} className="flex items-center gap-2">
                <input type="checkbox" checked={selected.includes(id)} onChange={(event) => toggleReport(id, event.target.checked)} />
                {form ? reportTitle(form, settings.vendors) : label}
              </label>)}
            </div>)}
          </div>
        </fieldset>}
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
