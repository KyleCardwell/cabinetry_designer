import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { DEFAULT_SETTINGS } from '../../elevation/model/constants.js';
import { syncRoom } from '../../elevation/model/room.js';
import { auto, room, run, wall } from '../../test/builders.js';
import ReportsButton from '../ReportsButton.jsx';
import ReportsDialog from '../ReportsDialog.jsx';
import { doorOrder } from '../doorOrder.js';
import { reportHeader } from '../header.js';
import { doorOrderDocument } from '../doorOrderPdf.js';
import { shippingList } from '../shippingList.js';
import { shippingListDocument } from '../shippingListPdf.js';
import { proBoxOrder } from '../proBoxOrder.js';
import { proBoxOrderDocument } from '../proBoxOrderPdf.js';
import { mergePdfs, pdfBytes, splitPdf } from '../pdf.js';
import { requestShopDrawings, saveBlob } from '../../api/drawings.js';

vi.mock('react', async (original) => ({ ...await original(), useState: vi.fn() }));
vi.mock('react-redux', () => ({ useDispatch: vi.fn(), useSelector: vi.fn() }));
vi.mock('../doorOrder.js', async (original) => ({ ...await original(), doorOrder: vi.fn() }));
vi.mock('../header.js', async (original) => ({ reportHeader: vi.fn((await original()).reportHeader) }));
vi.mock('../doorOrderPdf.js', async (original) => ({ ...await original(), doorOrderDocument: vi.fn() }));
vi.mock('../shippingList.js', async (original) => ({ ...await original(), shippingList: vi.fn() }));
vi.mock('../shippingListPdf.js', async (original) => ({ ...await original(), shippingListDocument: vi.fn() }));
vi.mock('../proBoxOrder.js', async (original) => ({ ...await original(), proBoxOrder: vi.fn() }));
vi.mock('../proBoxOrderPdf.js', async (original) => ({ ...await original(), proBoxOrderDocument: vi.fn() }));
vi.mock('../pdf.js', async (original) => ({ ...await original(), pdfBytes: vi.fn(), mergePdfs: vi.fn(), splitPdf: vi.fn() }));
vi.mock('../../api/drawings.js', async (original) => ({ ...await original(), requestShopDrawings: vi.fn(), saveBlob: vi.fn() }));

const nodes = (tree) => Array.isArray(tree) ? tree.flatMap(nodes)
  : tree && typeof tree === 'object' ? [tree, ...nodes(tree.props?.children)] : [];
const text = (tree) => Array.isArray(tree) ? tree.map(text).join('')
  : tree && typeof tree === 'object' ? text(tree.props?.children)
    : typeof tree === 'string' || typeof tree === 'number' ? String(tree) : '';
const component = (tree, type) => nodes(tree).find((node) => node.type === type);
const button = (tree, label) => nodes(tree).find((node) => node.type === 'button' && text(node) === label);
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
  // Exercise saved selections from before ProBox existed throughout the older report tests.
  storage = new Map([['ff.reports', '["door_order","shipping_list"]']]);
  vi.stubGlobal('localStorage', {
    getItem: vi.fn((key) => storage.get(key) ?? null),
    setItem: vi.fn((key, value) => storage.set(key, value)),
  });
  state = { elevation: {
    rooms: [syncRoom(room({ id: 'r1', name: 'Kitchen',
      walls: [wall({ runs: [run({ items: [auto('cab')] })] })],
      settingsOverrides: { report: { wood: 'Room oak' } },
    }), DEFAULT_SETTINGS)],
    activeRoomId: 'r1', settings: DEFAULT_SETTINGS, prefs: {},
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
  shippingList.mockReturnValue({ rows: [{ number: 1, kind: 'cabinet' }], warnings: [] });
  shippingListDocument.mockReturnValue({ content: ['Main Shipping List'] });
  proBoxOrder.mockReturnValue({ lines: [{ cab: 1 }], warnings: [] });
  proBoxOrderDocument.mockReturnValue({ content: ['ProBox Drawer Box Order'] });
  pdfBytes.mockImplementation(async (definition) => definition.content[0]);
  mergePdfs.mockResolvedValue(new Uint8Array([1]));
  requestShopDrawings.mockResolvedValue({ blob: new Blob([new Uint8Array([2])]), pages: 2, notes: [] });
  splitPdf.mockImplementation(async (_bytes, start, count) => `Shop ${start + 1}–${start + count}`);
});
afterEach(() => vi.unstubAllGlobals());

describe('Reports (RP2)', () => {
  it('defaults to all four reports and normalizes valid report ids (SR4)', () => {
    for (const saved of [undefined, '{invalid', 'null', '{}', '["unknown"]', '["door_order", "unknown"]']) {
      if (saved === undefined) storage.delete('ff.reports');
      else storage.set('ff.reports', saved);
      const { dialog } = openDialog();
      expect(checkbox(dialog.tree, 'Door Order Form').props.checked).toBe(true);
      expect(checkbox(dialog.tree, 'Main Shipping List').props.checked).toBe(true);
      expect(checkbox(dialog.tree, 'ProBox Drawer Box Order').props.checked).toBe(true);
      expect(checkbox(dialog.tree, 'Shop Drawings').props.checked).toBe(true);
    }
    storage.set('ff.reports', '["shipping_list", "door_order", "shipping_list"]');
    const { dialog } = openDialog();
    check(dialog, 'Main Shipping List', false);
    expect(JSON.parse(storage.get('ff.reports'))).toEqual(['door_order']);
    expect(checkbox(openDialog().dialog.tree, 'Main Shipping List').props.checked).toBe(false);
    expect(checkbox(openDialog().dialog.tree, 'ProBox Drawer Box Order').props.checked).toBe(false);
  });


  it('prints each checked report only for the picked copies that get it (SR1)', async () => {
    storage.set('ff.reports', '["door_order","probox_order"]');
    storage.set('ff.reportCopies', '["install","nike"]');
    const { dialog } = openDialog();
    await component(dialog.tree, 'form').props.onSubmit({ preventDefault: vi.fn() });
    dialog.render();
    expect(doorOrderDocument).not.toHaveBeenCalled();
    expect(shippingListDocument).not.toHaveBeenCalled();
    expect(proBoxOrderDocument.mock.calls.map((call) => call[2])).toEqual([['nike']]);
    expect(mergePdfs).toHaveBeenCalledWith(['ProBox Drawer Box Order']);
    expect(saveBlob.mock.calls[0][1]).toBe('Cardwell - Kitchen - ProBox Drawer Box Order.pdf');
    expect(text(nodes(dialog.tree).find((node) => node.props?.role === 'alert'))).toBe('Door Order Form: none of the picked copies get it.');
  });

  it('requests shipping and shop drawings for Install when none or all are checked (SR4)', async () => {
    for (const saved of ['[]', '["door_order","shipping_list","probox_order","shop_drawings"]']) {
      vi.clearAllMocks();
      storage.set('ff.reports', saved);
      storage.set('ff.reportCopies', '["install"]');
      const { dialog } = openDialog();
      expect(button(dialog.tree, 'Download').props.disabled).toBe(false);
      await component(dialog.tree, 'form').props.onSubmit({ preventDefault: vi.fn() });
      dialog.render();
      expect(shippingListDocument.mock.calls.map((call) => call[2])).toEqual([['install']]);
      expect(doorOrderDocument).not.toHaveBeenCalled();
      expect(proBoxOrderDocument).not.toHaveBeenCalled();
      expect(requestShopDrawings).toHaveBeenCalledTimes(1);
      expect(requestShopDrawings.mock.calls[0][0].shopDrawings.copies).toEqual(['INSTALL COPY']);
      expect(mergePdfs).toHaveBeenCalledWith(['Main Shipping List', 'Shop 1–2']);
      expect(nodes(dialog.tree).find((node) => node.props?.role === 'alert')).toBeUndefined();
    }
  });

  it('merges shop page ranges last in each copy packet (SR4)', async () => {
    storage.set('ff.reports', '[]');
    storage.set('ff.reportCopies', '["master","install"]');
    shippingListDocument.mockImplementation((_list, _header, [copy]) => ({ content: [`Main ${copy}`] }));
    doorOrderDocument.mockImplementation((_order, _header, [copy]) => ({ content: [`Doors ${copy}`] }));
    proBoxOrderDocument.mockImplementation((_order, _header, [copy]) => ({ content: [`Drawers ${copy}`] }));
    const { dialog } = openDialog();
    await component(dialog.tree, 'form').props.onSubmit({ preventDefault: vi.fn() });
    expect(mergePdfs).toHaveBeenCalledWith([
      'Main master', 'Doors master', 'Drawers master', 'Shop 1–2', 'Main install', 'Shop 3–4',
    ]);
    expect(requestShopDrawings).toHaveBeenCalledTimes(1);
    expect(requestShopDrawings.mock.calls[0][0].shopDrawings.copies).toEqual(['MASTER COPY', 'INSTALL COPY']);
    expect(splitPdf.mock.calls.map(([, start, count]) => [start, count])).toEqual([[0, 2], [2, 2]]);
    expect(saveBlob).toHaveBeenCalledTimes(1);
    expect(saveBlob.mock.calls[0][1]).toBe('Cardwell - Kitchen - Reports.pdf');
  });

  it('downloads only shop drawings for Install and Nike and shows layout notes (SR4)', async () => {
    storage.set('ff.reports', '["shop_drawings"]');
    storage.set('ff.reportCopies', '["install","nike"]');
    requestShopDrawings.mockResolvedValue({ blob: new Blob([new Uint8Array([2])]), pages: 2,
      notes: [{ kind: 'underFloor', view: 'Elevation B', percent: 44 }] });
    const { dialog } = openDialog();
    await component(dialog.tree, 'form').props.onSubmit({ preventDefault: vi.fn() });
    dialog.render();
    expect(requestShopDrawings).toHaveBeenCalledTimes(1);
    expect(requestShopDrawings.mock.calls[0][0].shopDrawings.copies).toEqual(['INSTALL COPY', 'NIKE COPY']);
    expect(mergePdfs).toHaveBeenCalledWith(['Shop 1–2', 'Shop 3–4']);
    expect(pdfBytes).not.toHaveBeenCalled();
    expect(saveBlob.mock.calls[0][1]).toBe('Cardwell - Kitchen - Shop Drawings.pdf');
    expect(text(component(dialog.tree, 'ul'))).toBe('Elevation B prints at 44% (under 70%)');
  });

  it('explains that the Order copy does not get shop drawings (SR4)', async () => {
    storage.set('ff.reports', '["shop_drawings"]');
    storage.set('ff.reportCopies', '["order"]');
    const { dialog } = openDialog();
    await component(dialog.tree, 'form').props.onSubmit({ preventDefault: vi.fn() });
    dialog.render();
    expect(requestShopDrawings).not.toHaveBeenCalled();
    expect(saveBlob).not.toHaveBeenCalled();
    expect(text(nodes(dialog.tree).find((node) => node.props?.role === 'alert')))
      .toBe('Shop Drawings: none of the picked copies get it.');
  });

  it('shows shop API errors and downloads the other selected reports (SR4)', async () => {
    storage.set('ff.reports', '["shipping_list","shop_drawings"]');
    storage.set('ff.reportCopies', '["master"]');
    requestShopDrawings.mockRejectedValue({ response: { status: 422,
      data: new Blob([JSON.stringify({ error: 'Invalid shop drawing payload' })]) } });
    const { dialog } = openDialog();
    await component(dialog.tree, 'form').props.onSubmit({ preventDefault: vi.fn() });
    dialog.render();
    expect(requestShopDrawings).toHaveBeenCalledTimes(1);
    expect(mergePdfs).toHaveBeenCalledWith(['Main Shipping List']);
    expect(saveBlob.mock.calls[0][1]).toBe('Cardwell - Kitchen - Main Shipping List.pdf');
    expect(text(nodes(dialog.tree).find((node) => node.props?.role === 'alert')))
      .toBe('Shop Drawings: Invalid shop drawing payload');
  });

  it('skips the shop request and explains when a room has no elevations (SR4)', async () => {
    storage.set('ff.reports', '["shop_drawings"]');
    state.elevation.rooms = [room({ id: 'r1', name: 'Kitchen' })];
    const { dialog } = openDialog();
    await component(dialog.tree, 'form').props.onSubmit({ preventDefault: vi.fn() });
    dialog.render();
    expect(requestShopDrawings).not.toHaveBeenCalled();
    expect(saveBlob).not.toHaveBeenCalled();
    expect(text(nodes(dialog.tree).find((node) => node.props?.role === 'alert')))
      .toBe('Shop Drawings: no elevations in this room.');
  });
});
