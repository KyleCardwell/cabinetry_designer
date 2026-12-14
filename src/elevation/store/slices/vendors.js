import { current } from '@reduxjs/toolkit';
import { v4 as uuid } from 'uuid';
import { isVendorList, nextVendorName } from '../../model/vendors.js';

export const vendorReducers = {
  addVendor: {
    reducer(state, action) {
      const vendors = current(state.settings).vendors;
      const next = [...vendors, { id: action.payload.id, name: nextVendorName(vendors), forms: [] }];
      if (!isVendorList(next)) return;
      state.settings.vendors = next;
    },
    prepare() {
      return { payload: { id: uuid() } };
    },
  },
  updateVendor(state, action) {
    const { vendorId, vendor } = action.payload;
    const vendors = current(state.settings).vendors;
    const updated = { ...vendor, id: vendorId, name: typeof vendor?.name === 'string' ? vendor.name.trim() : vendor?.name };
    const next = vendors.map((entry) => entry.id === vendorId ? updated : entry);
    if (!isVendorList(next)) return;
    state.settings.vendors = next;
  },
  deleteVendor(state, action) {
    const vendors = current(state.settings).vendors;
    const next = vendors.filter((vendor) => vendor.id !== action.payload.vendorId);
    if (!isVendorList(next)) return;
    state.settings.vendors = next;
  },
  moveVendor(state, action) {
    const { vendorId, by } = action.payload;
    if (by !== -1 && by !== 1) return;
    const vendors = current(state.settings).vendors;
    const index = vendors.findIndex((vendor) => vendor.id === vendorId);
    const destination = index + by;
    if (index === -1 || destination < 0 || destination >= vendors.length) return;
    const next = [...vendors];
    [next[index], next[destination]] = [next[destination], next[index]];
    if (!isVendorList(next)) return;
    state.settings.vendors = next;
  },
};
