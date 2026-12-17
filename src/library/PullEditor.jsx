import { useState } from 'react';
import { Button, Dialog, Input, Select } from '../ui/index.js';
import { useDispatch } from 'react-redux';
import { BUILT_IN_PULL_IDS, PULL_KINDS, PULL_SIZE_KEYS, defaultPullSizes, isPullList } from '../elevation/model/pulls.js';
import { updatePull } from '../elevation/store/elevationSlice.js';
import InchInput from '../elevation/components/InchInput.jsx';
import PricingFields from './PricingFields.jsx';

const KIND_LABELS = { pull: 'Pull', knob: 'Knob', tab: 'Tab' };
const SIZE_LABELS = { length: 'Length', centers: 'Centers', width: 'Width', diameter: 'Diameter', height: 'Height', projection: 'Projection' };

export default function PullEditor({ pull, pulls, services = [], onClose }) {
  const dispatch = useDispatch();
  const [draft, setDraft] = useState(() => structuredClone(pull));
  const builtIn = BUILT_IN_PULL_IDS.includes(pull.id);
  const savedPull = { ...draft, name: draft.name.trim() };
  const duplicateName = pulls.some((entry) => entry.id !== pull.id
    && entry.name.toLowerCase() === savedPull.name.toLowerCase());
  const reason = !savedPull.name ? 'Name is required'
    : duplicateName ? 'Name already used'
      : savedPull.kind === 'pull' && savedPull.centers > savedPull.length ? "Centers can't be longer than the pull"
        : !isPullList(pulls.map((entry) => entry.id === pull.id ? savedPull : entry))
          ? 'Not a valid pull' : '';
  const change = (key, value) => setDraft((previous) => ({ ...previous, [key]: value }));
  const changeKind = (kind) => setDraft((previous) => ({
    id: previous.id,
    name: previous.name,
    kind,
    ...defaultPullSizes(kind),
    projection: previous.projection,
    hardwarePullId: previous.hardwarePullId,
    price: previous.price,
    actualCost: previous.actualCost,
    labor: previous.labor,
  }));
  const changeSize = (key, value) => {
    if (value === null ? key !== 'centers' : !Number.isFinite(value) || value <= 0) return false;
    setDraft((previous) => {
      const next = { ...previous };
      if (value === null) delete next[key];
      else next[key] = value;
      return next;
    });
    return true;
  };

  return (
    <Dialog title={`Pull ${pull.name}`} onClose={onClose} closeOnBackdrop={false}>
      <div className="space-y-4">
        <label className="block text-xs text-gray-400">
          Name
          <Input required value={draft.name} onChange={(event) => change('name', event.target.value)} aria-label="Name" className="mt-1" />
        </label>
        <label className={`block text-xs text-gray-400 ${builtIn ? 'opacity-50' : ''}`}>
          Kind
          <Select value={draft.kind} disabled={builtIn} onChange={(event) => changeKind(event.target.value)} aria-label="Kind" className="mt-1">
            {PULL_KINDS.map((kind) => <option key={kind} value={kind}>{KIND_LABELS[kind]}</option>)}
          </Select>
        </label>
        <div className="grid grid-cols-2 gap-3">
          {[...PULL_SIZE_KEYS[draft.kind], 'projection'].map((key) => (
            <label key={key} className="block text-xs text-gray-400">
              {SIZE_LABELS[key]}{key === 'centers' ? ' (optional)' : ''}
              <InchInput
                value={draft[key] ?? null}
                allowBlank={key === 'centers'}
                required={key !== 'centers'}
                onCommit={(value) => changeSize(key, value)}
                aria-label={SIZE_LABELS[key]}
                className="mt-1"
              />
            </label>
          ))}
        </div>
        <PricingFields value={{ price: draft.price, actualCost: draft.actualCost, labor: draft.labor }}
          onChange={(value) => setDraft((previous) => ({ ...previous, ...value }))}
          showPricing={false} unitLabel="each" services={services} />
        {reason && <p role="status" className="text-xs text-red-400">{reason}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" onClick={onClose}>Cancel</Button>
          <Button
            type="button"
            disabled={Boolean(reason)}
            onClick={() => {
              if (reason) return;
              dispatch(updatePull({ pullId: pull.id, pull: savedPull }));
              onClose();
            }}
          >
            Save
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
