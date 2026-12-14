import { expect, it } from 'vitest';
import { DEFAULT_VENDORS, isVendorList } from '../../model/vendors.js';
import elevationReducer, {
  addVendor, createInitialElevationState, moveVendor, updateVendor,
} from '../elevationSlice.js';

it('rejects duplicate vendor names when editing shop vendors (MT2)', () => {
  const state = createInitialElevationState(null);
  const next = elevationReducer(state, updateVendor({
    vendorId: 'stillwater', vendor: { ...DEFAULT_VENDORS[1], name: 'alpha' },
  }));
  expect(next.settings.vendors).toEqual(DEFAULT_VENDORS);
});

it('adds uniquely named vendors and moves them within the list (MT2)', () => {
  let state = createInitialElevationState(null);
  const first = addVendor();
  state = elevationReducer(state, first);
  state = elevationReducer(state, updateVendor({
    vendorId: first.payload.id, vendor: { id: 'replacement', name: '  NEW VENDOR  ', forms: [] },
  }));
  expect(state.settings.vendors.at(-1)).toEqual({ id: first.payload.id, name: 'NEW VENDOR', forms: [] });
  const second = addVendor();
  state = elevationReducer(state, second);
  const third = addVendor();
  state = elevationReducer(state, third);
  expect(new Set([first.payload.id, second.payload.id, third.payload.id]).size).toBe(3);
  expect(state.settings.vendors.slice(-2).map(({ name }) => name)).toEqual(['New vendor 2', 'New vendor 3']);
  expect(isVendorList(state.settings.vendors)).toBe(true);
  state = elevationReducer(state, moveVendor({ vendorId: third.payload.id, by: -1 }));
  expect(state.settings.vendors.slice(-2).map(({ id }) => id)).toEqual([third.payload.id, second.payload.id]);
  const atEnd = state;
  expect(elevationReducer(atEnd, moveVendor({ vendorId: second.payload.id, by: 1 }))).toBe(atEnd);
  state = elevationReducer(state, moveVendor({ vendorId: third.payload.id, by: 1 }));
  expect(state.settings.vendors.at(-1).id).toBe(third.payload.id);
});
