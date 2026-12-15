import { vendorChoices } from '../../model/vendors.js';
import { controlBorder } from '../overrideHelpers.js';
import Field from './Field.jsx';

export default function VendorPick({ label = 'Order from', value, vendors, ruleText, onChange }) {
  const pick = value ?? '';
  const overridden = pick !== '';
  const choices = vendorChoices(vendors);
  const missing = overridden && !choices.some(({ id }) => id === pick);

  return (
    <Field label={label}>
      <select
        aria-label={label}
        value={pick}
        onChange={(event) => onChange(event.target.value || null)}
        className={`w-full rounded border ${controlBorder(overridden)} bg-gray-900 px-2.5 py-1.5 text-sm text-gray-100 focus:border-blue-500 focus:outline-none`}
      >
        <option value="">By rule ({ruleText || 'none'})</option>
        {missing && <option value={pick} disabled>Missing vendor</option>}
        {choices.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
      </select>
    </Field>
  );
}
