import { Select, Button } from '../../ui/index.js';
import { useState } from 'react';

export const LEVEL_NAMES = { team: 'shop standard', project: 'project settings', phase: 'phase settings' };

export default function MissingCatalogRow({ message, canMove, readOnly, options, ariaLabel, onMove }) {
  const [choice, setChoice] = useState(null);
  const reassignTo = options.some((o) => o.value === choice) ? choice : (options[0]?.value ?? '');
  return (
    <div className="flex flex-wrap items-center gap-2">
      <p>{message}{canMove && readOnly && ' Someone who can edit the room can move them.'}</p>
      {canMove && !readOnly && <>
        <label className="flex items-center gap-2">
          Move them to
          <Select value={reassignTo} onChange={(event) => setChoice(event.target.value)}
            aria-label={ariaLabel} className="w-auto">
            {options.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
          </Select>
        </label>
        <Button type="button" size="sm"
          onClick={() => onMove(reassignTo)}>Move</Button>
      </>}
    </div>
  );
}
