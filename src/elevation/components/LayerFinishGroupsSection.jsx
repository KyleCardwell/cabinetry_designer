import { useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Badge, Button, Card, ConfirmBox, Input, Select } from '../../ui/index.js';
import { LAYER_STYLE_PREFIX } from '../model/doorStyles.js';
import { finishGroupOptions, finishGroupText, resolveFinishGroup } from '../model/finishGroups.js';
import { findMaterial, materialOptions } from '../model/materials.js';
import { selectSettings } from '../store/selectors.js';
import {
  addLayerFinishGroup,
  deleteLayerFinishGroup,
  setLayerFinishGroupPick,
  updateLayerFinishGroup,
} from '../store/elevationSlice.js';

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
    <Input type="text" value={text} placeholder={placeholder} maxLength={maxLength}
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
      }} className="mt-1" />
  </label>;
}

function GroupMaterialField({ label, value, options, emptyText, catalogLoaded, onChange }) {
  const missing = value != null && !options.some((material) => material.id === value);
  return <label className="block text-xs text-gray-400">
    {label}
    <Select value={catalogLoaded ? value ?? '' : ''} className="mt-1"
      onChange={(event) => onChange(event.target.value || null)}>
      <option value="">{emptyText}</option>
      {catalogLoaded && missing && <option value={value} disabled>Missing material</option>}
      {options.map((material) => <option key={material.id} value={material.id}>{material.name}</option>)}
    </Select>
  </label>;
}

function groupTitle(group, level, materials) {
  return finishGroupText({ ...group, displayLabel: `${LAYER_STYLE_PREFIX[level]} ${group.label}` }, materials);
}

function FinishGroupCard({ level, group, materials, isDefault, ...props }) {
  return <Card
    {...props}
    title={groupTitle(group, level, materials)}
    detail={[group.grain && `${group.grain === 'vertical' ? 'Vertical' : 'Horizontal'} grain`,
      group.wireBrushed && 'Wire brushed'].filter(Boolean).join(' · ')}
    badges={isDefault && <Badge tone="set">Default</Badge>}
  />;
}

function FinishGroupEditor({ level, group, materials, faceMaterials }) {
  const dispatch = useDispatch();
  const save = (changes) => dispatch(updateLayerFinishGroup({ level, groupId: group.id, group: { ...group, ...changes } }));
  const sheetMaterial = findMaterial(materials, group.sheetMaterialId ?? group.materialId);

  return <div className="grid grid-cols-2 items-start gap-3">
    <GroupMaterialField label="Material" value={group.materialId} options={faceMaterials}
      emptyText="— pick a material —" catalogLoaded={materials.length > 0}
      onChange={(materialId) => save({ materialId })} />
    <GroupTextField label="Finish" value={group.finish} placeholder="Stain / paint / melamine color" maxLength={60}
      onSave={(finish) => save({ finish })} />
    <GroupMaterialField label="Sheet parts from" value={group.sheetMaterialId}
      options={faceMaterials.filter((material) => material.sheetKind)} emptyText="Same as material"
      catalogLoaded={materials.length > 0} onChange={(sheetMaterialId) => save({ sheetMaterialId })} />
    <label className="block text-xs text-gray-400">
      Grain
      <Select value={group.grain ?? ''} className="mt-1"
        onChange={(event) => save({ grain: event.target.value || null })}>
        <option value="">—</option>
        <option value="vertical">Vertical</option>
        <option value="horizontal">Horizontal</option>
      </Select>
    </label>
    <GroupTextField label="Edgeband" value={group.edgeband}
      placeholder={sheetMaterial?.edgeband ?? "Vendor's choice"} maxLength={40}
      onSave={(edgeband) => save({ edgeband: edgeband || null })} />
    <label className="flex h-full items-center gap-2 text-xs text-gray-400">
      <input type="checkbox" checked={group.wireBrushed}
        onChange={(event) => save({ wireBrushed: event.target.checked })} />
      Wire brushed
    </label>
  </div>;
}

export default function LayerFinishGroupsSection({ level }) {
  const dispatch = useDispatch();
  const settings = useSelector(selectSettings);
  const layer = useSelector((state) => state.elevation.layers[level]);
  const project = useSelector((state) => state.elevation.layers.project);
  const [openId, setOpenId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  const groups = layer?.values?.finishGroups ?? [];
  const projectGroups = project?.values?.finishGroups ?? [];
  const materials = settings.materials ?? [];
  const faceMaterials = materialOptions(materials, 'face');
  const { inherit, options } = finishGroupOptions(settings, level);
  const { group: defaultGroup } = resolveFinishGroup({
    ...settings,
    layerFinishGroups: (settings.layerFinishGroups ?? [])
      .filter((entry) => level === 'phase' || entry.level === 'project'),
  });
  const pick = layer?.values?.finishGroupId ?? '';
  const missing = pick !== '' && !options.some((option) => option.id === pick);
  const title = level === 'project' ? 'Project' : 'Phase';
  const addGroup = (baseId = null) => {
    const action = addLayerFinishGroup({ level, baseId });
    dispatch(action);
    setOpenId(action.payload.id);
    setDeletingId(null);
  };

  return <section className="space-y-3" aria-label={`${title} finish groups`}>
    <div className="flex items-center justify-between gap-3">
      <h3 className="text-sm font-semibold text-gray-300">Finish groups</h3>
      <Button size="sm" onClick={() => addGroup()}>Add</Button>
    </div>
    <p className="text-xs text-gray-500">
      Material, finish and grain for a set of rooms. Rooms, runs, cabinets and parts pick a group; editing it here changes every room that uses it.
    </p>
    <label className="block w-1/2 pr-1 text-xs text-gray-400">
      Default finish group
      <Select value={pick} className="mt-1"
        onChange={(event) => dispatch(setLayerFinishGroupPick({ level, groupId: event.target.value || null }))}>
        <option value="">{inherit.text}</option>
        {missing && <option value={pick} disabled>Missing group</option>}
        {options.map((option) => <option key={option.id} value={option.id}>{option.text}</option>)}
      </Select>
    </label>
    {!materials.length && <p className="text-xs text-gray-500">The shop&apos;s materials aren&apos;t loaded.</p>}
    {groups.map((group) => {
      const label = groupTitle(group, level, materials);
      return <FinishGroupCard key={group.id} level={level} group={group} materials={materials}
        isDefault={defaultGroup?.id === group.id} open={openId === group.id}
        onToggle={() => {
          setOpenId(openId === group.id ? null : group.id);
          setDeletingId(null);
        }}
        actions={<>
          <Button size="sm" onClick={() => addGroup(group.id)}>Copy</Button>
          <Button size="sm" onClick={() => {
            setOpenId(group.id);
            setDeletingId(group.id);
          }}>Delete</Button>
        </>}>
        <div className="space-y-3">
          {deletingId === group.id && <ConfirmBox label={`Delete ${label}`}
            onConfirm={() => {
              dispatch(deleteLayerFinishGroup({ level, groupId: group.id }));
              setOpenId(null);
              setDeletingId(null);
            }}
            onCancel={() => setDeletingId(null)}>
            Rooms that picked {label} will use the next group up and warn &quot;missing finish group&quot;. Delete {label}?
          </ConfirmBox>}
          <FinishGroupEditor level={level} group={group} materials={materials} faceMaterials={faceMaterials} />
        </div>
      </FinishGroupCard>;
    })}
    {level === 'phase' && projectGroups.length > 0 && <div className="space-y-3">
      <h4 className="text-xs font-semibold text-gray-400">From project</h4>
      {projectGroups.map((group) => <FinishGroupCard key={group.id} level="project" group={group}
        materials={materials} isDefault={defaultGroup?.id === group.id}
        actions={<Button size="sm" onClick={() => addGroup(group.id)}>Copy to phase</Button>} />)}
    </div>}
  </section>;
}
