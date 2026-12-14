export const VENDOR_FORMS = ['cabinetOrder', 'doorOrder', 'doorCheckIn', 'drawerBoxOrder'];

export const VENDOR_FORM_LABELS = {
  cabinetOrder: 'Cabinet order',
  doorOrder: 'Door order',
  doorCheckIn: 'Door check-in',
  drawerBoxOrder: 'Drawer box order',
};

export const DEFAULT_VENDORS = [
  { id: 'alpha', name: 'Alpha', forms: ['cabinetOrder', 'doorCheckIn'] },
  { id: 'stillwater', name: 'Stillwater', forms: ['doorOrder'] },
  { id: 'probox', name: 'ProBox', forms: ['drawerBoxOrder'] },
];

export const SHOP_VENDOR = { id: 'shop', name: 'Shop-built', forms: [] };

export function isVendor(vendor) {
  return Boolean(vendor) && typeof vendor === 'object' && !Array.isArray(vendor)
    && typeof vendor.id === 'string' && vendor.id.length > 0 && vendor.id !== 'shop'
    && typeof vendor.name === 'string' && vendor.name === vendor.name.trim()
    && vendor.name.length >= 1 && vendor.name.length <= 40
    && Array.isArray(vendor.forms) && vendor.forms.every((form) => VENDOR_FORMS.includes(form))
    && new Set(vendor.forms).size === vendor.forms.length;
}

export function isVendorList(vendors) {
  if (!Array.isArray(vendors) || !vendors.every(isVendor)) return false;
  return new Set(vendors.map(({ id }) => id)).size === vendors.length
    && new Set(vendors.map(({ name }) => name.trim().toLowerCase())).size === vendors.length;
}

export function findVendor(id, vendors) {
  return id === 'shop' ? SHOP_VENDOR : vendors.find((vendor) => vendor.id === id) ?? null;
}

export function vendorForForm(vendors, form) {
  return vendors.find((vendor) => vendor.forms.includes(form)) ?? null;
}

const REPORT_TITLES = {
  cabinetOrder: 'Cabinet Order',
  drawerBoxOrder: 'Drawer Box Order',
  doorOrder: 'Door Order Form',
  doorCheckIn: 'Door Check-In',
};

export function reportTitle(form, vendors) {
  const vendor = vendorForForm(vendors, form);
  const title = REPORT_TITLES[form];
  return vendor ? `${vendor.name} ${title}` : title;
}

export function vendorChoices(vendors) {
  return [...vendors, SHOP_VENDOR];
}

export function nextVendorName(vendors) {
  const names = new Set(vendors.map(({ name }) => name.trim().toLowerCase()));
  let name = 'New vendor';
  let number = 2;
  while (names.has(name.toLowerCase())) name = `New vendor ${number++}`;
  return name;
}
