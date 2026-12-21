import { Button } from '../../ui/index.js';
import CoordInput from '../profileEditor/CoordInput.jsx';

const FIELDS = { w: 'W', h: 'H', d: 'D', x: 'Left x', y: 'Front y', z: 'Bottom z' };

export default function BoxPanel({ box, onChange, onFit, readOnly, readOnlyFields = [], fields = Object.keys(FIELDS) }) {
  return (
    <section className="space-y-2">
      <h2 className="text-sm font-medium text-gray-200">Size box</h2>
      <p className="text-xs text-gray-400">In/out in a cabinet is set on the accessory (Library → Accessories) and on each placement.</p>
      <div className="grid grid-cols-3 gap-2">
        {fields.map((key) => (
          <label key={key} className="space-y-1 text-xs text-gray-400">
            <span>{FIELDS[key]}</span>
            <CoordInput aria-label={FIELDS[key]} value={box[key]} disabled={readOnly || readOnlyFields.includes(key)}
              onCommit={(value) => !readOnly && !readOnlyFields.includes(key) && onChange({ ...box, [key]: value })} />
          </label>
        ))}
      </div>
      {onFit && <Button type="button" disabled={readOnly} onClick={onFit}
      >
        Fit to drawing
      </Button>}
    </section>
  );
}
