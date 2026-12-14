import { useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { LAYER_STYLE_PREFIX } from '../model/doorStyles.js';
import { finishGroupOptions, finishGroupText } from '../model/finishGroups.js';
import { findMaterial, materialOptions } from '../model/materials.js';
import { selectSettings } from '../store/selectors.js';
import {
  addLayerFinishGroup,
  deleteLayerFinishGroup,
  setLayerFinishGroupPick,
  updateLayerFinishGroup,
} from '../store/elevationSlice.js';

const INPUT_CLASS = 'w-full rounded border border-gray-600 bg-gray-900 px-2.5 py-1.5 text-sm text-gray-100 focus:border-blue-500 focus:outline-none';
const BUTTON_CLASS = 'rounded border border-gray-600 px-2.5 py-1.5 text-xs text-gray-200 hover:bg-gray-700';

function GroupTextField({ label, value, placeholder, maxLength, onSave }) {
  const [text, setText] = useState(value ?? '');
  useEffect(() => setText(value ?? ''), [value]);
  const commit = () => {
    const trimmed = text.trim();
    if (trimmed !== (value ?? '')) onSave(trimmed);
    setText(trimmed);
  };

  return <label className="block text-xs text-gray-400">
    {label}
    <input type="text" value={text} placeholder={placeholder} maxLength={maxLength}
      onChange={(event) => setText(event.target.value)} onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          commit();
        }
        if (event.key === 'Escape') {
          event.preventDefault();
          setText(value ?? '');
        }
      }} className={`mt-1 ${INPUT_CLASS}`} />
  </label>;
}

function GroupMaterialField({ label, value, options, emptyText, catalogLoaded, onChange }) {
  const missing = value != null && !options.some((material) => material.id === value);
  return <label className="block text-xs text-gray-400">
    {label}
    <select value={catalogLoaded ? value ?? '' : ''} className={`mt-1 ${INPUT_CLASS}`}
      onChange={(event) => onChange(event.target.value || null)}>
      <option value="">{emptyText}</option>
      {catalogLoaded && missing && <option value={value} disabled>Missing material</option>}
      {options.map((material) => <option key={material.id} value={material.id}>{material.name}</option>)}
    </select>
  </label>;
}

function FinishGroupBlock({ level, group, groups, materials, faceMaterials }) {
  const dispatch = useDispatch();
  const [name, setName] = useState(group.name);
  const [deleting, setDeleting] = useState(false);
  useEffect(() => setName(group.name), [group.name]);
  const title = finishGroupText({ ...group, displayLabel: `${LAYER_STYLE_PREFIX[level]} ${group.label}` });
  const trimmed = name.trim();
  const error = !trimmed ? 'Every group needs a name'
    : groups.some((entry) => entry.id !== group.id && entry.name.trim().toLowerCase() === trimmed.toLowerCase())
    ? 'Another group already has this name' : '';
  const errorId = `${level}-finish-group-${group.id}-error`;
  const save = (changes) => dispatch(updateLayerFinishGroup({ level, groupId: group.id, group: { ...group, ...changes } }));
  const commitName = () => {
    if (error) return;
    if (trimmed !== group.name) save({ name: trimmed });
    setName(trimmed);
  };
  const sheetMaterial = findMaterial(materials, group.sheetMaterialId ?? group.materialId);

  return <div className="space-y-3 rounded border border-gray-700 p-3" role="group" aria-label={title}>
    <div className="flex items-start justify-between gap-2">
      <strong className="text-sm font-bold text-gray-200">{title}</strong>
      <button type="button" className={BUTTON_CLASS} onClick={() => setDeleting(true)}>Delete</button>
    </div>
    {deleting && <div role="alertdialog" aria-label={`Delete ${title}`} className="space-y-2 rounded border border-gray-700 p-2">
      <p className="text-xs text-gray-300">
        Rooms that picked {title} will use the next group up and warn &quot;missing finish group&quot;. Delete {title}?
      </p>
      <div className="flex gap-2">
        <button type="button" className={BUTTON_CLASS}
          onClick={() => dispatch(deleteLayerFinishGroup({ level, groupId: group.id }))}>Delete</button>
        <button type="button" className={BUTTON_CLASS} onClick={() => setDeleting(false)}>Cancel</button>
      </div>
    </div>}
    <label className="block text-xs text-gray-400">
      Name
      <input type="text" value={name} maxLength={40}
        aria-invalid={Boolean(error)} aria-describedby={error ? errorId : undefined}
        onChange={(event) => setName(event.target.value)}
        onBlur={() => {
          if (error) setName(group.name);
          else commitName();
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            commitName();
          }
          if (event.key === 'Escape') {
            event.preventDefault();
            setName(group.name);
          }
        }} className={`mt-1 w-full rounded border bg-gray-900 px-2.5 py-1.5 text-sm text-gray-100 focus:outline-none ${error ? 'border-red-500 focus:border-red-500' : 'border-gray-600 focus:border-blue-500'}`} />
    </label>
    {error && <p id={errorId} className="text-xs text-red-400" role="alert">{error}</p>}
    <GroupMaterialField label="Material" value={group.materialId} options={faceMaterials}
      emptyText="— pick a material —" catalogLoaded={materials.length > 0}
      onChange={(materialId) => save({ materialId })} />
    <GroupMaterialField label="Sheet parts from" value={group.sheetMaterialId}
      options={faceMaterials.filter((material) => material.sheetKind)} emptyText="Same as material"
      catalogLoaded={materials.length > 0} onChange={(sheetMaterialId) => save({ sheetMaterialId })} />
    <GroupTextField label="Finish" value={group.finish} placeholder="Stain / paint / melamine color" maxLength={60}
      onSave={(finish) => save({ finish })} />
    <label className="flex items-center gap-2 text-xs text-gray-400">
      <input type="checkbox" checked={group.wireBrushed}
        onChange={(event) => save({ wireBrushed: event.target.checked })} />
      Wire brushed
    </label>
    <label className="block text-xs text-gray-400">
      Grain
      <select value={group.grain ?? ''} className={`mt-1 ${INPUT_CLASS}`}
        onChange={(event) => save({ grain: event.target.value || null })}>
        <option value="">—</option>
        <option value="vertical">Vertical</option>
        <option value="horizontal">Horizontal</option>
      </select>
    </label>
    <GroupTextField label="Edgeband" value={group.edgeband}
      placeholder={sheetMaterial?.edgeband ?? "Vendor's choice"} maxLength={40}
      onSave={(edgeband) => save({ edgeband: edgeband || null })} />
  </div>;
}

export default function LayerFinishGroupsSection({ level }) {
  const dispatch = useDispatch();
  const settings = useSelector(selectSettings);
  const layer = useSelector((state) => state.elevation.layers[level]);
  const [baseId, setBaseId] = useState('');
  const groups = layer?.values?.finishGroups ?? [];
  const materials = settings.materials ?? [];
  const faceMaterials = materialOptions(materials, 'face');
  const { inherit, options } = finishGroupOptions(settings, level);
  const selectedBase = options.some((option) => option.id === baseId) ? baseId : '';
  const pick = layer?.values?.finishGroupId ?? '';
  const missing = pick !== '' && !options.some((option) => option.id === pick);
  const title = level === 'project' ? 'Project' : 'Phase';

  return <section className="space-y-3 border-t border-gray-700 pt-4" aria-label={`${title} finish groups`}>
    <h3 className="text-sm font-semibold text-gray-300">Finish groups</h3>
    <p className="text-xs text-gray-500">
      Material, finish and grain for a set of rooms. Rooms, runs, cabinets and parts pick a group; editing it here changes every room that uses it.
    </p>
    <label className="block text-xs text-gray-400">
      Default
      <select value={pick} className={`mt-1 ${INPUT_CLASS}`}
        onChange={(event) => dispatch(setLayerFinishGroupPick({ level, groupId: event.target.value || null }))}>
        <option value="">{inherit.text}</option>
        {missing && <option value={pick} disabled>Missing group</option>}
        {options.map((option) => <option key={option.id} value={option.id}>{option.text}</option>)}
      </select>
    </label>
    {!materials.length && <p className="text-xs text-gray-500">The shop&apos;s materials aren&apos;t loaded.</p>}
    {groups.map((group) => <FinishGroupBlock key={group.id} level={level} group={group} groups={groups}
      materials={materials} faceMaterials={faceMaterials} />)}
    <div className="flex items-end gap-2">
      <label className="block min-w-0 flex-1 text-xs text-gray-400">
        New from
        <select value={selectedBase} onChange={(event) => setBaseId(event.target.value)} className={`mt-1 ${INPUT_CLASS}`}>
          <option value="">Blank</option>
          {options.map((option) => <option key={option.id} value={option.id}>{option.text}</option>)}
        </select>
      </label>
      <button type="button" className={BUTTON_CLASS}
        onClick={() => dispatch(addLayerFinishGroup({ level, baseId: selectedBase || null }))}>New</button>
    </div>
  </section>;
}
