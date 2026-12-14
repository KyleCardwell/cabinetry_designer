import { controlBorder } from '../overrideHelpers.js';
import Field from './Field.jsx';

export default function FinishGroupPick({ label = 'Finish group', value, options, onChange, mixed = false }) {
  const pick = mixed ? '__mixed__' : value ?? '';
  const overridden = !mixed && pick !== '';
  const missing = overridden && !options.options.some((option) => option.id === pick);

  return (
    <Field label={label}>
      <select
        aria-label={label}
        value={pick}
        onChange={(event) => onChange(event.target.value || null)}
        className={`w-full rounded border ${controlBorder(overridden)} bg-gray-900 px-2.5 py-1.5 text-sm text-gray-100 focus:border-blue-500 focus:outline-none`}
      >
        {mixed && <option value="__mixed__" disabled>Mixed</option>}
        <option value="">{options.inherit.text}</option>
        {missing && <option value={pick} disabled>Missing group</option>}
        {options.options.map((option) => (
          <option key={option.id} value={option.id}>{option.text}</option>
        ))}
      </select>
    </Field>
  );
}
