import { Select } from '../../../ui/index.js';

export default function SlideSelect({ value, automatic, slides, label, onChange }) {
  return (
    <Select aria-label={label} value={value ?? ''}
      onChange={(event) => onChange(event.target.value || null)}>
      <option value="">{automatic}</option>
      {slides.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
      {value && !slides.some(({ id }) => id === value) && (
        <option value={value}>{`Missing (${value})`}</option>
      )}
    </Select>
  );
}
