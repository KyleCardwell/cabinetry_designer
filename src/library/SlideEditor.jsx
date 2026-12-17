import { useState } from 'react';
import { Button, Dialog, Input, Select } from '../ui/index.js';
import { useDispatch } from 'react-redux';
import { BUILT_IN_SLIDE_IDS, SLIDE_MOUNTS, isSlideList } from '../elevation/model/slides.js';
import { updateSlide } from '../elevation/store/elevationSlice.js';
import InchInput from '../elevation/components/InchInput.jsx';
import PricingFields from './PricingFields.jsx';

const MOUNT_LABELS = { undermount: 'Undermount', side: 'Side mount' };
const TEXT_LABELS = { name: 'Name', brand: 'Brand', model: 'Model', description: 'Description' };
const SIZE_LABELS = { sideClearance: 'Side clearance (per side)', backClearance: 'Back clearance (behind box)', minBelow: 'Min below', minAbove: 'Min above', height: 'Slide height' };
const LENGTH_LABELS = { nominal: 'Nominal', length: 'Length', extension: 'Extension' };
const FLAG_LABELS = { clips: 'Clips', softClose: 'Soft close', heavyDuty: 'Heavy duty' };

export default function SlideEditor({ slide, slides, services = [], onClose }) {
  const dispatch = useDispatch();
  const [draft, setDraft] = useState(() => structuredClone(slide));
  const builtIn = BUILT_IN_SLIDE_IDS.includes(slide.id);
  const savedSlide = {
    ...draft,
    ...Object.fromEntries(Object.keys(TEXT_LABELS).map((key) => [key, draft[key].trim()])),
    lengths: [...draft.lengths].sort((a, b) => a.nominal - b.nominal),
  };
  const duplicateName = slides.some((entry) => entry.id !== slide.id
    && entry.name.toLowerCase() === savedSlide.name.toLowerCase());
  const duplicateLength = new Set(draft.lengths.map(({ nominal }) => nominal)).size !== draft.lengths.length;
  const reason = !savedSlide.name ? 'Name is required'
    : duplicateName ? 'Name already used'
      : duplicateLength ? 'Each length can only be listed once'
        : !isSlideList(slides.map((entry) => entry.id === slide.id ? savedSlide : entry))
          ? 'Not a valid slide' : '';
  const change = (key, value) => setDraft((previous) => ({ ...previous, [key]: value }));
  const changeSize = (key, value) => {
    if (!Number.isFinite(value) || (key === 'height' ? value <= 0 : value < 0)) return false;
    change(key, value);
    return true;
  };
  const changeLength = (index, key, value) => {
    if (value === null ? key === 'nominal' : !Number.isFinite(value) || value <= 0) return false;
    setDraft((previous) => ({
      ...previous,
      lengths: previous.lengths.map((entry, row) => {
        if (row !== index) return entry;
        const next = { ...entry };
        if (value === null) delete next[key];
        else next[key] = value;
        return next;
      }),
    }));
    return true;
  };
  const addLength = () => setDraft((previous) => {
    if (previous.lengths.length >= 40) return previous;
    const sorted = [...previous.lengths].sort((a, b) => a.nominal - b.nominal);
    const last = sorted.at(-1).nominal;
    const gap = sorted.length > 1 ? last - sorted.at(-2).nominal : 1;
    return { ...previous, lengths: [...previous.lengths, { nominal: last + gap }] };
  });

  return (
    <Dialog title={`Slide ${slide.name}`} onClose={onClose} closeOnBackdrop={false}>
      <div className="space-y-4">
        {Object.entries(TEXT_LABELS).map(([key, label]) => (
          <label key={key} className="block text-xs text-gray-400">
            {label}
            <Input
              required={key === 'name'}
              maxLength={key === 'name' ? undefined : 120}
              value={draft[key]}
              onChange={(event) => change(key, event.target.value)}
              aria-label={label}
              className="mt-1"
            />
          </label>
        ))}
        <label className={`block text-xs text-gray-400 ${builtIn ? 'opacity-50' : ''}`}>
          Mount
          <Select value={draft.mount} disabled={builtIn} onChange={(event) => change('mount', event.target.value)} aria-label="Mount" className="mt-1">
            {SLIDE_MOUNTS.map((mount) => <option key={mount} value={mount}>{MOUNT_LABELS[mount]}</option>)}
          </Select>
        </label>
        <div className="grid grid-cols-2 gap-3">
          {Object.entries(SIZE_LABELS).map(([key, label]) => (
            <label key={key} className="block text-xs text-gray-400">
              {label}
              <InchInput
                value={draft[key]}
                required
                displayStep={1 / 64}
                onCommit={(value) => changeSize(key, value)}
                aria-label={label}
                className="mt-1"
              />
            </label>
          ))}
        </div>
        <div className="flex flex-wrap gap-4">
          {Object.entries(FLAG_LABELS).map(([key, label]) => (
            <label key={key} className="flex items-center gap-2 text-sm text-gray-300">
              <input type="checkbox" checked={draft[key]} onChange={(event) => change(key, event.target.checked)} aria-label={label} />
              {label}
            </label>
          ))}
        </div>
        <div className="space-y-2">
          <h3 className="text-sm font-medium text-gray-100">Lengths</h3>
          <p className="text-xs text-gray-400">Length and Extension are optional.</p>
          <table className="w-full text-left text-sm text-gray-300">
            <thead className="text-xs text-gray-400">
              <tr>
                {['Nominal', 'Length', 'Extension', 'Actions'].map((label) => (
                  <th key={label} scope="col" className="px-1 py-2 font-medium">{label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {draft.lengths.map((entry, index) => (
                <tr key={index}>
                  {Object.entries(LENGTH_LABELS).map(([key, label]) => (
                    <td key={key} className="p-1">
                      <InchInput
                        value={entry[key] ?? null}
                        allowBlank={key !== 'nominal'}
                        required={key === 'nominal'}
                        displayStep={1 / 64}
                        onCommit={(value) => changeLength(index, key, value)}
                        aria-label={`${label} ${index + 1}`}
                      />
                    </td>
                  ))}
                  <td className="p-1">
                    <Button
                      type="button"
                      disabled={draft.lengths.length === 1}
                      aria-label={`Remove length ${index + 1}`}
                      onClick={() => {
                        if (draft.lengths.length > 1) change('lengths', draft.lengths.filter((_, row) => row !== index));
                      }}
                    >Remove</Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <Button type="button" disabled={draft.lengths.length >= 40} onClick={addLength}>Add length</Button>
        </div>
        <PricingFields value={{ price: draft.price, actualCost: draft.actualCost, labor: draft.labor }}
          onChange={(value) => setDraft((previous) => ({ ...previous, ...value }))}
          showPricing={false} unitLabel="pair" services={services} />
        {reason && <p role="status" className="text-xs text-red-400">{reason}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" onClick={onClose}>Cancel</Button>
          <Button
            type="button"
            disabled={Boolean(reason)}
            onClick={() => {
              if (reason) return;
              dispatch(updateSlide({ slideId: slide.id, slide: savedSlide }));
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
