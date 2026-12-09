import { formatInchesInput } from '../../model/units.js';
import InchInput from '../InchInput.jsx';
import Field from './Field.jsx';

const SELECT_CLASS = 'w-full rounded border border-gray-600 bg-gray-900 px-2.5 py-1.5 text-sm text-gray-100 focus:border-blue-500 focus:outline-none';

export default function SinkFaucetFields({ settings, value, onChange }) {
  const shapes = (settings.shapes ?? [])
    .filter((shape) => shape.kind === 'fixture' && !shape.archived)
    .sort((a, b) => a.name.localeCompare(b.name));
  const unavailable = value && !shapes.some(({ id }) => id === value.shapeId);
  const current = settings.shapes?.find(({ id }) => id === value?.shapeId);
  const inchField = (key, label, fallback) => (
    <Field label={key === 'offset' ? `${label} (+ right)` : label}>
      <InchInput value={value[key]} allowBlank placeholder={formatInchesInput(fallback)}
        aria-label={`Faucet ${label.toLowerCase()}`} onCommit={(next) => {
          if (next !== null && (!Number.isFinite(next) || (key === 'behind' && next < 0))) return false;
          const faucet = { ...value };
          if (next === null) delete faucet[key];
          else faucet[key] = next;
          onChange(faucet);
        }} />
    </Field>
  );

  return (
    <div className="space-y-2.5 border-t border-gray-700 pt-2.5">
      <Field label="Faucet">
        <select aria-label="Faucet" value={value?.shapeId ?? ''} className={SELECT_CLASS}
          onChange={(event) => {
            const shapeId = event.target.value;
            if (!shapeId) return onChange(undefined);
            const shape = shapes.find(({ id }) => id === shapeId);
            onChange({ ...value, shapeId, mount: value?.mount ?? (/wall/i.test(shape.name) ? 'wall' : 'deck') });
          }}>
          <option value="">None</option>
          {shapes.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
          {unavailable && <option value={value.shapeId}>{current?.name ?? 'Missing shape'} (archived)</option>}
        </select>
      </Field>
      {value && <>
        <Field label="Mount">
          <select aria-label="Faucet mount" value={value.mount} className={SELECT_CLASS}
            onChange={(event) => onChange({ ...value, mount: event.target.value })}>
            <option value="deck">Deck</option>
            <option value="wall">Wall</option>
          </select>
        </Field>
        {inchField('offset', 'Offset', 0)}
        {value.mount === 'deck' ? inchField('behind', 'Behind sink', 2) : inchField('height', 'Height above top', 10)}
      </>}
    </div>
  );
}
