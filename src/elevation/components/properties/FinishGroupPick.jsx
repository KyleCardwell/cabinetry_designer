import { Select } from '../../../ui/index.js';
import Field from './Field.jsx';

export default function FinishGroupPick({ label = 'Finish group', value, options, onChange, mixed = false }) {
  const pick = mixed ? '__mixed__' : value ?? '';
  const overridden = !mixed && pick !== '';
  const missing = overridden && !options.options.some((option) => option.id === pick);

  return (
    <Field label={label}>
      <Select
        aria-label={label}
        value={pick}
        onChange={(event) => onChange(event.target.value || null)}
        overridden={overridden}
      >
        {mixed && <option value="__mixed__" disabled>Mixed</option>}
        <option value="">{options.inherit.text}</option>
        {missing && <option value={pick} disabled>Missing group</option>}
        {options.options.map((option) => (
          <option key={option.id} value={option.id}>{option.text}</option>
        ))}
      </Select>
    </Field>
  );
}
