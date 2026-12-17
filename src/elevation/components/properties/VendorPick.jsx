import { Select } from '../../../ui/index.js';
import { vendorChoices } from '../../model/vendors.js';
import Field from './Field.jsx';

export default function VendorPick({ label = 'Order from', value, vendors, ruleText, onChange }) {
  const pick = value ?? '';
  const overridden = pick !== '';
  const choices = vendorChoices(vendors);
  const missing = overridden && !choices.some(({ id }) => id === pick);

  return (
    <Field label={label}>
      <Select
        aria-label={label}
        value={pick}
        onChange={(event) => onChange(event.target.value || null)}
        overridden={overridden}
      >
        <option value="">By rule ({ruleText || 'none'})</option>
        {missing && <option value={pick} disabled>Missing vendor</option>}
        {choices.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
      </Select>
    </Field>
  );
}
