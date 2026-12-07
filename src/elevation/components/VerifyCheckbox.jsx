import { shortSourceLabel } from './overrideHelpers.js';

export default function VerifyCheckbox({ ariaLabel, setsPick, own, inherited, source, onChange }) {
  const checked = setsPick ? own === true : inherited === true;
  const title = setsPick ? undefined
    : `Set where the pick is set${source ? ` (${shortSourceLabel(source)})` : ''}`;

  return (
    <label title={title} className={`mt-1 flex items-center gap-1.5 text-xs ${checked ? 'text-red-400' : 'text-gray-400'}`}>
      <input
        type="checkbox"
        aria-label={ariaLabel}
        checked={checked}
        disabled={!setsPick}
        onChange={(event) => onChange(event.target.checked)}
      />
      Verify
    </label>
  );
}
