import { expect, it } from 'vitest';
import { DEFAULT_VENDORS, VENDOR_FORMS, isVendorList, vendorForForm } from '../vendors.js';

it.each([
  [DEFAULT_VENDORS, 'cabinetOrder', 'alpha'],
  [DEFAULT_VENDORS, 'doorOrder', 'stillwater'],
  [DEFAULT_VENDORS, 'doorCheckIn', 'alpha'],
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
  ['shipping-only vendors', [{ id: 'x', name: 'X', forms: [] }], true],
])('validates vendor lists with %s (MT2)', (_, vendors, expected) => {
  expect(isVendorList(vendors)).toBe(expected);
});
