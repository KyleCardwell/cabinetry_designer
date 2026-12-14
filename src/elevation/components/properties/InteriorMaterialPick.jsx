import { controlBorder } from '../overrideHelpers.js';
import Field from './Field.jsx';

export default function InteriorMaterialPick({ label, value, choices, onChange, mixed = false }) {
  const choice = choices.options.find((option) => option.value.kind === value?.kind
    && option.value.materialId === value?.materialId
    && option.value.finishGroupId === value?.finishGroupId);
  const pick = mixed ? '__mixed__' : JSON.stringify(choice?.value ?? value ?? null);
  const overridden = !mixed && value != null;
  const missing = overridden && !choice;

  return (
    <Field label={label}>
      <select
        aria-label={label}
        value={pick}
        onChange={(event) => onChange(JSON.parse(event.target.value))}
        className={`w-full rounded border ${controlBorder(overridden)} bg-gray-900 px-2.5 py-1.5 text-sm text-gray-100 focus:border-blue-500 focus:outline-none`}
      >
        {mixed && <option value="__mixed__" disabled>Mixed</option>}
        <option value={JSON.stringify(choices.inherit.value)}>{choices.inherit.text}</option>
        {missing && <option value={pick} disabled>{value.kind === 'finished' ? 'Missing group' : 'Missing material'}</option>}
        {choices.options.map((option) => {
          const key = JSON.stringify(option.value);
          return <option key={key} value={key}>{option.text}</option>;
        })}
      </select>
    </Field>
  );
}
