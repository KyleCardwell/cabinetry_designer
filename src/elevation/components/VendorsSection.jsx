import { Button } from '../../ui/index.js';
import { useEffect, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { SHOP_VENDOR, VENDOR_FORMS, VENDOR_FORM_LABELS, vendorForForm } from '../model/vendors.js';
import { addVendor, deleteVendor, moveVendor, updateVendor } from '../store/elevationSlice.js';

// Move-up/down icon buttons stay native (UI16).
const BUTTON = 'rounded border border-gray-600 px-2 py-1 text-xs text-gray-300 hover:bg-gray-700 disabled:cursor-not-allowed disabled:opacity-50';

function VendorRow({ vendor, vendors, index, focusName }) {
  const dispatch = useDispatch();
  const input = useRef(null);
  const [name, setName] = useState(vendor.name);
  useEffect(() => setName(vendor.name), [vendor.name]);
  useEffect(() => {
    if (focusName) input.current?.focus();
  }, [focusName]);

  const trimmed = name.trim();
  const error = !trimmed ? 'Every vendor needs a name'
    : vendors.some((entry) => entry.id !== vendor.id && entry.name.toLowerCase() === trimmed.toLowerCase())
    ? 'Another vendor already has this name' : '';
  const errorId = `vendor-${vendor.id}-error`;
  const commit = () => {
    if (error) return;
    if (trimmed !== vendor.name) dispatch(updateVendor({ vendorId: vendor.id, vendor: { ...vendor, name: trimmed } }));
    setName(trimmed);
  };

  return (
    <tr className="border-b border-gray-700 align-top">
      <td className="py-2 pr-2">
        <input
          ref={input}
          type="text"
          aria-label={`Name for ${vendor.name}`}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? errorId : undefined}
          value={name}
          maxLength={40}
          onChange={(event) => setName(event.target.value)}
          onBlur={() => {
            if (error) setName(vendor.name);
            else commit();
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              commit();
            }
            if (event.key === 'Escape') {
              event.preventDefault();
              setName(vendor.name);
            }
          }}
          className={`w-full min-w-36 px-2.5 py-1.5 bg-gray-900 border ${error ? 'border-red-500 focus:border-red-500' : 'border-gray-600 focus:border-blue-500'} rounded text-sm text-gray-100 focus:outline-none`}
        />
        {error && <p id={errorId} className="mt-1 text-xs text-red-400" role="alert">{error}</p>}
      </td>
      {VENDOR_FORMS.map((form) => (
        <td key={form} className="px-2 py-3 text-center">
          <input
            type="checkbox"
            aria-label={`${VENDOR_FORM_LABELS[form]} for ${vendor.name}`}
            checked={vendor.forms.includes(form)}
            onChange={(event) => dispatch(updateVendor({
              vendorId: vendor.id,
              vendor: {
                ...vendor,
                forms: event.target.checked ? [...vendor.forms, form] : vendor.forms.filter((entry) => entry !== form),
              },
            }))}
          />
        </td>
      ))}
      <td className="py-2 pl-2">
        <div className="flex gap-1">
          <button type="button" className={BUTTON} aria-label={`Move ${vendor.name} up`} disabled={index === 0}
            onClick={() => dispatch(moveVendor({ vendorId: vendor.id, by: -1 }))}>↑</button>
          <button type="button" className={BUTTON} aria-label={`Move ${vendor.name} down`} disabled={index === vendors.length - 1}
            onClick={() => dispatch(moveVendor({ vendorId: vendor.id, by: 1 }))}>↓</button>
          <Button type="button" size="sm" aria-label={`Remove ${vendor.name}`}
            onClick={() => {
              if (window.confirm(`Parts picked to come from ${vendor.name} go back to the shop's rules. Remove ${vendor.name}?`)) {
                dispatch(deleteVendor({ vendorId: vendor.id }));
              }
            }}>Remove</Button>
        </div>
      </td>
    </tr>
  );
}

export default function VendorsSection() {
  const dispatch = useDispatch();
  const vendors = useSelector((state) => state.elevation.settings.vendors);
  const [focusVendorId, setFocusVendorId] = useState(null);

  return (
    <section className="mt-6 space-y-3" aria-labelledby="vendors-heading">
      <h3 id="vendors-heading" className="text-sm font-semibold text-gray-300">Vendors</h3>
      <p className="text-xs text-gray-500">Who the shop orders from. Each vendor gets the order forms ticked here.</p>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs text-gray-400">
          <thead>
            <tr>
              <th scope="col" className="pb-2 pr-2 font-medium">Name</th>
              {VENDOR_FORMS.map((form) => <th key={form} scope="col" className="px-2 pb-2 text-center font-medium">{VENDOR_FORM_LABELS[form]}</th>)}
              <th scope="col" className="pb-2 pl-2 font-medium"><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody>
            {vendors.map((vendor, index) => <VendorRow key={vendor.id} vendor={vendor} vendors={vendors} index={index} focusName={vendor.id === focusVendorId} />)}
            <tr>
              <td colSpan={VENDOR_FORMS.length + 2} className="py-3">
                <span className="text-gray-300">{SHOP_VENDOR.name}</span> · <span className="text-gray-500">built in</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <Button type="button" size="sm" onClick={() => {
        const action = addVendor();
        setFocusVendorId(action.payload.id);
        dispatch(action);
      }}>Add vendor</Button>
      {VENDOR_FORMS.map((form) => {
        const count = vendors.filter((vendor) => vendor.forms.includes(form)).length;
        const label = VENDOR_FORM_LABELS[form].toLowerCase();
        if (count === 1) return null;
        const parts = form === 'doorOrder' ? '5-piece doors'
          : form === 'cabinetOrder' ? 'cabinets, slab doors and sheet parts' : null;
        return (
          <p key={form} className="text-xs text-gray-500">
            {count === 0
              ? `No vendor gets the ${label} form; ${parts ? `${parts} have no vendor.` : 'it prints without a vendor name.'}`
              : `${parts ? `${parts[0].toUpperCase()}${parts.slice(1)} go to` : 'Reports use'} the first vendor with the ${label} form: ${vendorForForm(vendors, form).name}.`}
          </p>
        );
      })}
    </section>
  );
}
