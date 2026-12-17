import { useState } from 'react';
import { Button, Dialog, Input, Select } from '../ui/index.js';
import { useDispatch } from 'react-redux';
import { DESIGN_SLOTS, SEEDED_DESIGN_IDS, isDoorDesignList, profileNamesFor } from '../elevation/model/doorDesigns.js';
import { DOOR_CONSTRUCTIONS, RAIL_SHAPES } from '../elevation/model/doorStyles.js';
import { updateDoorDesign } from '../elevation/store/elevationSlice.js';
import InchInput from '../elevation/components/InchInput.jsx';

const PROFILE_NAME_LABELS = { outside: 'Outside edge', inside: 'Inside edge', flatPanel: 'Flat panel', slab: 'Slab face' };
const CONSTRUCTION_LABELS = {
  five_piece: '5-piece',
  slab: 'Slab',
};

export function doorDesignForSave(draft) {
  return {
    ...draft,
    code: draft.code.trim(),
    vendor: (draft.vendor ?? '').trim() || null,
    description: draft.description.trim(),
    profileNames: Object.fromEntries(Object.entries(profileNamesFor(draft.construction))
      .map(([key, fallback]) => [key, (draft.profileNames[key] ?? fallback).trim() || fallback])),
    slots: DESIGN_SLOTS[draft.construction],
  };
}

export function doorDesignWithConstruction(previous, construction) {
  return {
    ...previous,
    construction,
    profileNames: { ...profileNamesFor(construction), outside: previous.profileNames.outside },
    slabCore: construction === 'slab' ? 'hardwood' : null,
    panelJoint: construction === 'five_piece' ? 'curved' : null,
  };
}

export default function DoorDesignEditor({ design, designs, onClose }) {
  const dispatch = useDispatch();
  const [draft, setDraft] = useState(() => structuredClone(design));
  const seeded = SEEDED_DESIGN_IDS.includes(design.id);
  const arched = draft.topRail.shape !== 'flat' || draft.bottomRail.shape !== 'flat';
  const savedDesign = doorDesignForSave(draft);
  const duplicateCode = designs.some((entry) => entry.id !== design.id
    && entry.code.toLowerCase() === savedDesign.code.toLowerCase());
  const reason = !savedDesign.code ? 'Code is required'
    : duplicateCode ? 'Code already used'
      : !isDoorDesignList(designs.map((entry) => entry.id === design.id ? savedDesign : entry))
        ? 'Not a valid design' : '';
  const change = (key, value) => setDraft((previous) => ({ ...previous, [key]: value }));
  const changeConstruction = (construction) => setDraft((previous) => doorDesignWithConstruction(previous, construction));
  const changeDefault = (key, value) => {
    if (value !== null && (!Number.isFinite(value) || value <= 0)) return false;
    setDraft((previous) => {
      const defaults = { ...previous.defaults };
      if (value === null) delete defaults[key];
      else defaults[key] = value;
      return { ...previous, defaults };
    });
    return true;
  };

  return (
    <Dialog title={`Door design ${design.code}`} onClose={onClose} closeOnBackdrop={false}>
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <label className="block text-xs text-gray-400">
            Code
            <Input required value={draft.code} onChange={(event) => change('code', event.target.value)} aria-label="Code" className="mt-1" />
          </label>
          <label className="block text-xs text-gray-400">
            Vendor (optional)
            <Input value={draft.vendor ?? ''} onChange={(event) => change('vendor', event.target.value)} aria-label="Vendor" className="mt-1" />
          </label>
        </div>
        <label className="block text-xs text-gray-400">
          Description
          <textarea value={draft.description} onChange={(event) => change('description', event.target.value)} aria-label="Description" rows={3} className="mt-1 w-full rounded border border-gray-600 bg-gray-900 px-2.5 py-1.5 text-sm text-gray-100 focus:border-blue-500 focus:outline-none" />
        </label>
        <label className={`block text-xs text-gray-400 ${seeded ? 'opacity-50' : ''}`}>
          Construction
          <Select value={draft.construction} disabled={seeded} onChange={(event) => changeConstruction(event.target.value)} aria-label="Construction" className="mt-1">
            {DOOR_CONSTRUCTIONS.map((construction) => (
              <option key={construction} value={construction}>{CONSTRUCTION_LABELS[construction]}</option>
            ))}
          </Select>
        </label>
        <section className="space-y-2">
          <h3 className="text-sm font-semibold text-gray-300">Names when no profile is picked</h3>
          <div className="grid grid-cols-2 gap-3">
            {Object.entries(profileNamesFor(draft.construction)).map(([key, placeholder]) => (
              <label key={key} className="block text-xs text-gray-400">
                {PROFILE_NAME_LABELS[key]}
                <Input
                  value={draft.profileNames[key] ?? placeholder}
                  placeholder={placeholder}
                  maxLength={40}
                  aria-label={PROFILE_NAME_LABELS[key]}
                  onChange={(event) => change('profileNames', { ...draft.profileNames, [key]: event.target.value })}
                  className="mt-1"
                />
              </label>
            ))}
          </div>
        </section>
        {draft.construction === 'five_piece' && (
          <label className={`block text-xs text-gray-400 ${seeded ? 'opacity-50' : ''}`}>
            Panel joint
            <Select value={draft.panelJoint} disabled={seeded} onChange={(event) => change('panelJoint', event.target.value)} aria-label="Panel joint" className="mt-1">
              <option value="curved">Standard (tongue + curve)</option>
              <option value="square">Square shoulder (micro)</option>
            </Select>
          </label>
        )}
        {draft.construction === 'slab' && (
          <label className={`block text-xs text-gray-400 ${seeded ? 'opacity-50' : ''}`}>
            Core
            <Select value={draft.slabCore} disabled={seeded} onChange={(event) => change('slabCore', event.target.value)} aria-label="Core" className="mt-1">
              <option value="hardwood">Hardwood</option>
              <option value="mdf">MDF core</option>
            </Select>
          </label>
        )}
        <section className="space-y-2">
          <h3 className="text-sm font-semibold text-gray-300">Defaults</h3>
          <div className="grid grid-cols-2 gap-3">
            {[
              ['thickness', 'Thickness'],
              ...(draft.construction === 'five_piece' ? [
                ['stileWidth', 'Stile & rail width'], ['panelThickness', 'Panel thickness'],
              ] : []),
              ['slabBelow', 'Slab below'],
            ].map(([key, label]) => (
              <label key={key} className="block text-xs text-gray-400">
                {label}
                <InchInput
                  value={draft.defaults[key] ?? null}
                  allowBlank
                  displayStep={1 / 16}
                  aria-label={label}
                  onCommit={(value) => changeDefault(key, value)}
                  className="mt-1"
                />
              </label>
            ))}
          </div>
          <p className="text-xs text-gray-400">Leave empty for no default.</p>
        </section>
        <div className="grid grid-cols-2 gap-3">
          {[['topRail', 'Top rail'], ['bottomRail', 'Bottom rail']].map(([key, label]) => (
            <label key={key} className={`block text-xs text-gray-400 ${seeded ? 'opacity-50' : ''}`}>
              {label}
              <Select value={draft[key].shape} disabled={seeded} onChange={(event) => change(key, { shape: event.target.value })} aria-label={label} className="mt-1">
                {RAIL_SHAPES.map((shape) => (
                  <option key={shape} value={shape}>{shape[0].toUpperCase()}{shape.slice(1)}</option>
                ))}
              </Select>
            </label>
          ))}
        </div>
        {arched && <p className="text-xs text-gray-400">Drawn flat until arched rails are added.</p>}
        {seeded && <p className="text-xs text-gray-400">Built-in design: construction, core, panel joint and rail shapes are fixed.</p>}
        <p className="text-xs text-gray-400">Profile slots: {DESIGN_SLOTS[draft.construction].join(', ')}</p>
        {reason && <p role="status" className="text-xs text-red-400">{reason}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" onClick={onClose}>Cancel</Button>
          <Button
            type="button"
            disabled={Boolean(reason)}
            onClick={() => {
              if (reason) return;
              dispatch(updateDoorDesign({ designId: design.id, design: savedDesign }));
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
