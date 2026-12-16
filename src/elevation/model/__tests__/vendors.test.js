import { expect, it } from 'vitest';
import { DEFAULT_VENDORS, VENDOR_FORMS, isVendorList, reportTitle, vendorForForm } from '../vendors.js';

it.each([
  ['seeds', DEFAULT_VENDORS, ['Alpha Cabinet Order', 'Stillwater Door Order Form', 'ProBox Drawer Box Order']],
  ['renamed drawer vendor', DEFAULT_VENDORS.map((vendor) => vendor.id === 'probox' ? { ...vendor, name: 'Drawer Co' } : vendor),
    ['Alpha Cabinet Order', 'Stillwater Door Order Form', 'Drawer Co Drawer Box Order']],
  ['unassigned forms', [], ['Cabinet Order', 'Door Order Form', 'Drawer Box Order']],
  ['shared cabinet form', [
    ...DEFAULT_VENDORS.map((vendor) => vendor.id === 'alpha' ? { ...vendor, name: 'ACC' } : vendor),
    { id: 'other', name: 'Other', forms: ['cabinetOrder'] },
  ], ['ACC Cabinet Order', 'Stillwater Door Order Form', 'ProBox Drawer Box Order']],
])('names report titles for %s (MT2)', (_label, vendors, expected) => {
  expect(VENDOR_FORMS.map((form) => reportTitle(form, vendors))).toEqual(expected);
});

it.each([
  [DEFAULT_VENDORS, 'cabinetOrder', 'alpha'],
  [DEFAULT_VENDORS, 'doorOrder', 'stillwater'],
  [DEFAULT_VENDORS, 'drawerBoxOrder', 'probox'],
  [[
    { id: 'A', name: 'A', forms: ['cabinetOrder'] },
    { id: 'B', name: 'B', forms: ['cabinetOrder'] },
  ], 'cabinetOrder', 'A'],
  ...VENDOR_FORMS.map((form) => [[], form, null]),
])('uses the first vendor assigned to %s / %s (MT2)', (vendors, form, expected) => {
  expect(vendorForForm(vendors, form)?.id ?? null).toBe(expected);
});

it.each([
  ['duplicate ids', [{ id: 'x', name: 'X', forms: [] }, { id: 'x', name: 'Y', forms: [] }], false],
  ['blank names', [{ id: 'x', name: '  ', forms: [] }], false],
  ['duplicate names', [{ id: 'x', name: 'Alpha', forms: [] }, { id: 'y', name: ' alpha ', forms: [] }], false],
  ['unknown forms', [{ id: 'x', name: 'X', forms: ['cutList'] }], false],
  ['shop ids', [{ id: 'shop', name: 'X', forms: [] }], false],
  ['duplicate forms', [{ id: 'x', name: 'X', forms: ['doorOrder', 'doorOrder'] }], false],
  ['saved check-in assignment', DEFAULT_VENDORS.map((vendor) => vendor.id === 'alpha'
    ? { ...vendor, forms: [...vendor.forms, 'doorCheckIn'] } : vendor), true],
  ['shipping-only vendors', [{ id: 'x', name: 'X', forms: [] }], true],
])('validates vendor lists with %s (MT2)', (_, vendors, expected) => {
  expect(isVendorList(vendors)).toBe(expected);
});
