import { Button } from '../../ui/index.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { DEFAULT_SETTINGS } from '../../elevation/model/constants.js';
import { newFinishGroup } from '../../elevation/model/finishGroups.js';
import { syncRoom } from '../../elevation/model/room.js';
import { auto, room, run, wall } from '../../test/builders.js';
import ReportsButton from '../ReportsButton.jsx';
import ReportsDialog from '../ReportsDialog.jsx';
import { doorOrder } from '../doorOrder.js';
import { reportHeader } from '../header.js';
import { doorOrderDocument } from '../doorOrderPdf.js';
import { doorCheckIn } from '../doorCheckIn.js';
import { doorCheckInDocument } from '../doorCheckInPdf.js';
import { shippingList } from '../shippingList.js';
import { shippingListDocument } from '../shippingListPdf.js';
import { proBoxOrder } from '../proBoxOrder.js';
import { proBoxOrderDocument } from '../proBoxOrderPdf.js';
import { alphaOrder } from '../alphaOrder.js';
import { alphaOrderDocument } from '../alphaOrderPdf.js';
import { mergePdfs, pdfBytes, splitPdf } from '../pdf.js';
import { requestShopDrawings, saveBlob } from '../../api/drawings.js';

vi.mock('react', async (original) => ({ ...await original(), useState: vi.fn() }));
vi.mock('react-redux', () => ({ useDispatch: vi.fn(), useSelector: vi.fn() }));
vi.mock('../doorOrder.js', async (original) => ({ ...await original(), doorOrder: vi.fn() }));
vi.mock('../header.js', async (original) => ({ reportHeader: vi.fn((await original()).reportHeader) }));
vi.mock('../doorOrderPdf.js', async (original) => ({ ...await original(), doorOrderDocument: vi.fn() }));
vi.mock('../doorCheckIn.js', async (original) => ({ ...await original(), doorCheckIn: vi.fn() }));
vi.mock('../doorCheckInPdf.js', async (original) => ({ ...await original(), doorCheckInDocument: vi.fn() }));
vi.mock('../shippingList.js', async (original) => ({ ...await original(), shippingList: vi.fn() }));
vi.mock('../shippingListPdf.js', async (original) => ({ ...await original(), shippingListDocument: vi.fn() }));
vi.mock('../proBoxOrder.js', async (original) => ({ ...await original(), proBoxOrder: vi.fn() }));
vi.mock('../proBoxOrderPdf.js', async (original) => ({ ...await original(), proBoxOrderDocument: vi.fn() }));
vi.mock('../alphaOrder.js', async (original) => ({ ...await original(), alphaOrder: vi.fn() }));
vi.mock('../alphaOrderPdf.js', async (original) => ({ ...await original(), alphaOrderDocument: vi.fn() }));
vi.mock('../pdf.js', async (original) => ({ ...await original(), pdfBytes: vi.fn(), mergePdfs: vi.fn(), splitPdf: vi.fn() }));
vi.mock('../../api/drawings.js', async (original) => ({ ...await original(), requestShopDrawings: vi.fn(), saveBlob: vi.fn() }));

const nodes = (tree) => Array.isArray(tree) ? tree.flatMap(nodes)
  : tree && typeof tree === 'object' ? [tree, ...nodes(tree.props?.children)] : [];
const text = (tree) => Array.isArray(tree) ? tree.map(text).join('')
  : tree && typeof tree === 'object' ? text(tree.props?.children)
    : typeof tree === 'string' || typeof tree === 'number' ? String(tree) : '';
const component = (tree, type) => nodes(tree).find((node) => node.type === type);
const button = (tree, label) => nodes(tree).find((node) => (node.type === 'button' || node.type === Button) && text(node) === label);
const checkbox = (tree, label) => component(nodes(tree).find((node) => node.type === 'label' && text(node).trim() === label), 'input');
let current;
let state;
let storage;

// Keep hook state while inspecting JSX, as in the other project dialog tests.
function renderComponent(Component, props = {}) {
  const owner = { slots: [], cursor: 0, tree: null };
  owner.render = () => {
    current = owner;
    owner.cursor = 0;
    owner.tree = Component(props);
    return owner.tree;
  };
  owner.render();
  return owner;
}
function openDialog(trigger = renderComponent(ReportsButton)) {
  button(trigger.tree, 'Reports…').props.onClick();
  trigger.render();
  return { trigger, dialog: renderComponent(ReportsDialog, component(trigger.tree, ReportsDialog).props) };
}
function check(dialog, label, checked) {
  checkbox(dialog.tree, label).props.onChange({ target: { checked } });
  dialog.render();
}

beforeEach(() => {
  vi.clearAllMocks();
  // Obsolete reports-by-copies selections are ignored by the new modes.
  storage = new Map([['ff.reports', '["door_order","shipping_list"]']]);
  vi.stubGlobal('localStorage', {
    getItem: vi.fn((key) => storage.get(key) ?? null),
    setItem: vi.fn((key, value) => storage.set(key, value)),
  });
  state = { elevation: {
    rooms: [syncRoom(room({ id: 'r1', name: 'Kitchen',
      walls: [wall({ runs: [run({ items: [auto('cab')] })] })],
      settingsOverrides: { report: { edgebandAlert: 'Match sample' } },
      boxMaterial: { materialId: 'mat-white-melamine' },
      finishGroupId: 'P',
    }), DEFAULT_SETTINGS)],
    activeRoomId: 'r1', settings: DEFAULT_SETTINGS, prefs: {},
    layers: { project: { values: { finishGroups: [
      { ...newFinishGroup([], null, 'P'), materialId: 'mat-paint-grade', finish: 'SW Alabaster' },
    ] } } },
    source: 'cloud', cloud: { project: { id: 42, name: 'Cardwell', address: '123 Main' }, room: { lastVersion: null } },
  } };
  useSelector.mockImplementation((select) => select(state));
  useDispatch.mockReturnValue(vi.fn());
  useState.mockImplementation((initial) => {
    const owner = current;
    const index = owner.cursor++;
    if (!(index in owner.slots)) owner.slots[index] = typeof initial === 'function' ? initial() : initial;
    return [owner.slots[index], (value) => {
      owner.slots[index] = typeof value === 'function' ? value(owner.slots[index]) : value;
    }];
  });
  doorOrder.mockReturnValue({ pages: [{ styleId: 'default', type: 'slab', header: { style: 'Slab', edgeProfile: 'Square' } }], warnings: [] });
  doorOrderDocument.mockReturnValue({ content: ['Door Order Form'] });
  doorCheckIn.mockReturnValue({ pages: [{ wood: 'PAINT GRADE', finish: 'SW Alabaster', lines: [] }], warnings: [] });
  doorCheckInDocument.mockReturnValue({ content: ['Door Check-In'] });
  shippingList.mockReturnValue({ rows: [{ number: 1, kind: 'cabinet' }], warnings: [] });
  shippingListDocument.mockReturnValue({ content: ['Main Shipping List'] });
  proBoxOrder.mockReturnValue({ lines: [{ cab: 1 }], warnings: [] });
  proBoxOrderDocument.mockReturnValue({ content: ['ProBox Drawer Box Order'] });
  alphaOrder.mockReturnValue({ lines: [{ number: 1 }], warnings: [] });
  alphaOrderDocument.mockReturnValue({ content: ['Alpha Cabinet Order'] });
  pdfBytes.mockImplementation(async (definition) => definition.content[0]);
  mergePdfs.mockResolvedValue(new Uint8Array([1]));
  requestShopDrawings.mockResolvedValue({ blob: new Blob([new Uint8Array([2])]), pages: 2, notes: [] });
  splitPdf.mockImplementation(async (_bytes, start, count) => `Shop ${start + 1}–${start + count}`);
});
afterEach(() => vi.unstubAllGlobals());

describe('Reports', () => {
  it('keeps separate mode selections and checks or clears all packets (SR6)', () => {
    storage.set('ff.reportCopies', '[]');
    const { dialog } = openDialog();
    const names = ['Master', 'Shop', 'Install', 'Nike', 'Cabinet', 'Door', 'Drawer'];
    expect(names.map((name) => checkbox(dialog.tree, name).props.checked)).toEqual([true, true, true, true, false, false, false]);
    expect(checkbox(dialog.tree, 'Include shop drawings').props.disabled).toBe(true);
    expect(checkbox(dialog.tree, 'Include shop drawings').props.checked).toBe(false);
    check(dialog, 'All packets', true);
    expect(names.every((name) => checkbox(dialog.tree, name).props.checked)).toBe(true);
    expect(checkbox(dialog.tree, 'All packets').props.checked).toBe(true);
    check(dialog, 'All packets', false);
    expect(names.every((name) => !checkbox(dialog.tree, name).props.checked)).toBe(true);
    expect(button(dialog.tree, 'Download').props.disabled).toBe(true);
    check(dialog, 'Individual', true);
    expect(button(dialog.tree, 'Download').props.disabled).toBe(true);
    check(dialog, 'Door Order Form', true);
    check(dialog, 'Packets', true);
    expect(button(dialog.tree, 'Download').props.disabled).toBe(true);
    check(dialog, 'Individual', true);
    expect(checkbox(dialog.tree, 'Door Order Form').props.checked).toBe(true);
    expect(storage.get('ff.reportMode')).toBe('individual');
    expect(JSON.parse(storage.get('ff.reportPackets'))).toEqual([]);
    expect(JSON.parse(storage.get('ff.individualReports'))).toEqual(['door_order']);
    expect(checkbox(openDialog().dialog.tree, 'Door Order Form').props.checked).toBe(true);
  });

  it('downloads an individual cabinet report using the vendor name (MT2)', async () => {
    state.elevation.settings = { ...DEFAULT_SETTINGS,
      vendors: DEFAULT_SETTINGS.vendors.map((vendor) => vendor.id === 'alpha' ? { ...vendor, name: 'ACC' } : vendor),
    };
    storage.set('ff.reportPackets', '[]');
    const { dialog } = openDialog();
    check(dialog, 'Individual', true);
    check(dialog, 'ACC Cabinet Order', true);
    expect(button(dialog.tree, 'Download').props.disabled).toBe(false);
    await component(dialog.tree, 'form').props.onSubmit({ preventDefault: vi.fn() });
    expect(alphaOrderDocument.mock.calls.map((call) => call[2])).toEqual([['single']]);
    expect(alphaOrder).toHaveBeenCalledWith(state.elevation.rooms[0], expect.any(Object), expect.objectContaining({ job: 'Cardwell' }));
    expect(shippingListDocument).not.toHaveBeenCalled();
    expect(proBoxOrderDocument).not.toHaveBeenCalled();
    expect(requestShopDrawings).not.toHaveBeenCalled();
    expect(mergePdfs).toHaveBeenCalledWith(['Alpha Cabinet Order']);
    expect(saveBlob.mock.calls[0][1]).toBe('Cardwell - Kitchen - ACC Cabinet Order.pdf');
  });

  it('adds drawings last in Drawer Order only when requested (SR6)', async () => {
    for (const include of [false, true]) {
      vi.clearAllMocks();
      storage.set('ff.reportPackets', '["drawer_order"]');
      storage.set('ff.drawerOrderDrawings', JSON.stringify(include));
      const { dialog } = openDialog();
      expect(checkbox(dialog.tree, 'Include shop drawings').props.disabled).toBe(false);
      await component(dialog.tree, 'form').props.onSubmit({ preventDefault: vi.fn() });
      expect(proBoxOrderDocument.mock.calls.map((call) => call[2])).toEqual([['drawer_order']]);
      expect(requestShopDrawings).toHaveBeenCalledTimes(include ? 1 : 0);
      if (include) expect(requestShopDrawings.mock.calls[0][0].shopDrawings.copies).toEqual([null]);
      expect(mergePdfs).toHaveBeenCalledWith(include ? ['ProBox Drawer Box Order', 'Shop 1–2'] : ['ProBox Drawer Box Order']);
      expect(saveBlob.mock.calls[0][1]).toBe('Cardwell - Kitchen - Drawer Order Packet.pdf');
    }
  });

  it('merges check-in and other reports in packet order with one request per drawing kind (DC1)', async () => {
    const { dialog } = openDialog();
    check(dialog, 'All packets', true);
    check(dialog, 'Include shop drawings', true);
    expect(storage.get('ff.drawerOrderDrawings')).toBe('true');
    shippingListDocument.mockImplementation((_list, _header, [packet]) => ({ content: [`Main ${packet}`] }));
    doorOrderDocument.mockImplementation((_order, _header, [packet]) => ({ content: [`Doors ${packet}`] }));
    doorCheckInDocument.mockImplementation((_checkIn, _header, [packet]) => ({ content: [`Check-in ${packet}`] }));
    alphaOrderDocument.mockImplementation((_order, _header, [packet]) => ({ content: [`Cabinets ${packet}`] }));
    proBoxOrderDocument.mockImplementation((_order, _header, [packet]) => ({ content: [`Drawers ${packet}`] }));
    requestShopDrawings.mockImplementation(async (payload) => ({ blob: new Blob([new Uint8Array([2])]),
      pages: payload.shopDrawings.views === false ? 1 : 2, notes: [] }));
    await component(dialog.tree, 'form').props.onSubmit({ preventDefault: vi.fn() });
    expect(mergePdfs).toHaveBeenCalledWith([
      'Main master', 'Cabinets master', 'Check-in master', 'Doors master', 'Drawers master', 'Shop 1–2',
      'Main shop', 'Cabinets shop', 'Check-in shop', 'Doors shop', 'Drawers shop', 'Shop 3–4',
      'Main install', 'Shop 5–6', 'Main nike', 'Check-in nike', 'Drawers nike', 'Shop 7–8',
      'Cabinets cabinet_order', 'Check-in cabinet_order', 'Shop 9–10', 'Doors door_order', 'Shop 1–1', 'Drawers drawer_order', 'Shop 11–12',
    ]);
    expect(requestShopDrawings).toHaveBeenCalledTimes(2);
    expect(requestShopDrawings.mock.calls.map(([payload]) => payload.shopDrawings.copies)).toEqual([
      ['MASTER COPY', 'SHOP COPY', 'INSTALL COPY', 'NIKE COPY', null, null], [null],
    ]);
    expect(saveBlob.mock.calls[0][1]).toBe('Cardwell - Kitchen - Reports.pdf');
  });

  it('prints individual reports once in list order with unlabeled drawings and layout notes (SR6)', async () => {
    storage.set('ff.reportMode', 'individual');
    storage.set('ff.individualReports', '["shop_drawings","probox_order"]');
    state.elevation.rooms[0].finishGroupId = null;
    requestShopDrawings.mockResolvedValue({ blob: new Blob([new Uint8Array([2])]), pages: 2,
      notes: [{ kind: 'underFloor', view: 'Elevation B', percent: 44 }] });
    const { dialog } = openDialog();
    await component(dialog.tree, 'form').props.onSubmit({ preventDefault: vi.fn() });
    dialog.render();
    expect(requestShopDrawings).toHaveBeenCalledTimes(1);
    expect(requestShopDrawings.mock.calls[0][0].shopDrawings.copies).toEqual([null]);
    expect(proBoxOrderDocument.mock.calls.map((call) => call[2])).toEqual([['single']]);
    expect(mergePdfs).toHaveBeenCalledWith(['ProBox Drawer Box Order', 'Shop 1–2']);
    expect(saveBlob.mock.calls[0][1]).toBe('Cardwell - Kitchen - Reports.pdf');
    expect(nodes(component(dialog.tree, 'ul')).filter((node) => node.type === 'li').map(text)).toEqual([
      'No finish group picked for this room; Wood and Finish print blank.',
      'Elevation B prints at 44% (under 70%)',
    ]);
    expect(reportHeader).toHaveBeenCalledTimes(1);
  });

  it('prints Door Order with just the door form and spec page and explains missing doors (SR6)', async () => {
    storage.set('ff.reportPackets', '["door_order"]');
    const { dialog } = openDialog();
    await component(dialog.tree, 'form').props.onSubmit({ preventDefault: vi.fn() });
    expect(doorOrderDocument.mock.calls.map((call) => call[2])).toEqual([['door_order']]);
    expect(requestShopDrawings).toHaveBeenCalledTimes(1);
    expect(requestShopDrawings.mock.calls[0][0].shopDrawings).toMatchObject({ views: false, copies: [null], spec: { details: [] } });
    expect(mergePdfs).toHaveBeenCalledWith(['Door Order Form', 'Shop 1–2']);
    expect(saveBlob.mock.calls[0][1]).toBe('Cardwell - Kitchen - Door Order Packet.pdf');
    vi.clearAllMocks();
    storage.set('ff.reportMode', 'individual');
    storage.set('ff.individualReports', '["door_spec"]');
    state.elevation.rooms = [room({ id: 'r1', name: 'Kitchen' })];
    const empty = openDialog().dialog;
    await component(empty.tree, 'form').props.onSubmit({ preventDefault: vi.fn() });
    empty.render();
    expect(requestShopDrawings).not.toHaveBeenCalled();
    expect(saveBlob).not.toHaveBeenCalled();
    expect(text(nodes(empty.tree).find((node) => node.props?.role === 'alert'))).toBe('Door Spec Page: no doors in this room.');
  });

  it('shows drawing API errors and downloads the other reports in the packet (SR6)', async () => {
    storage.set('ff.reportPackets', '["master"]');
    requestShopDrawings.mockRejectedValue({ response: { status: 422,
      data: new Blob([JSON.stringify({ error: 'Invalid shop drawing payload' })]) } });
    const { dialog } = openDialog();
    await component(dialog.tree, 'form').props.onSubmit({ preventDefault: vi.fn() });
    dialog.render();
    expect(requestShopDrawings).toHaveBeenCalledTimes(1);
    expect(mergePdfs).toHaveBeenCalledWith(['Main Shipping List', 'Alpha Cabinet Order', 'Door Check-In', 'Door Order Form', 'ProBox Drawer Box Order']);
    expect(saveBlob.mock.calls[0][1]).toBe('Cardwell - Kitchen - Master Packet.pdf');
    expect(text(nodes(dialog.tree).find((node) => node.props?.role === 'alert'))).toBe('Shop Drawings: Invalid shop drawing payload');
  });

  it('skips the drawing request when there are no elevations (SR6)', async () => {
    storage.set('ff.reportMode', 'individual');
    storage.set('ff.individualReports', '["shop_drawings"]');
    state.elevation.rooms = [room({ id: 'r1', name: 'Kitchen' })];
    const { dialog } = openDialog();
    await component(dialog.tree, 'form').props.onSubmit({ preventDefault: vi.fn() });
    dialog.render();
    expect(requestShopDrawings).not.toHaveBeenCalled();
    expect(saveBlob).not.toHaveBeenCalled();
    expect(text(nodes(dialog.tree).find((node) => node.props?.role === 'alert'))).toBe('Shop Drawings: no elevations in this room.');
  });
});
