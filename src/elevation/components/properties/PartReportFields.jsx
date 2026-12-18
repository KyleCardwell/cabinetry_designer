import { Select } from '../../../ui/index.js';
import { useEffect, useMemo, useState } from 'react';
import { useDispatch } from 'react-redux';
import { withBuildCache } from '../../model/buildCache.js';
import { cornerLegBDetails } from '../../model/cornerLegs.js';
import { runDoorDetails } from '../../model/doorDetails.js';
import { finishGroupOptions, finishGroupText, itemFinishGroup } from '../../model/finishGroups.js';
import { itemFacts } from '../../model/items/itemFacts.js';
import { cabinetOrderSheetPart } from '../../model/items/itemReport.js';
import { roomParts } from '../../model/parts.js';
import { FRONT_FORMS, roomVendors } from '../../model/vendorRules.js';
import { setPartFinishGroup, setReportPartField } from '../../store/elevationSlice.js';
import { controlBorder } from '../overrideHelpers.js';
import Field from './Field.jsx';
import FinishGroupPick from './FinishGroupPick.jsx';
import VendorPick from './VendorPick.jsx';

export function ReportTextField({
  label, value = '', onCommit, maxLength, placeholder, overridden = false, multiline = false,
}) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  const Control = multiline ? 'textarea' : 'input';

  const commit = () => {
    const trimmed = text.trim();
    onCommit(trimmed);
    setText(trimmed);
  };

  return (
    <Field label={label}>
      <Control
        type={multiline ? undefined : 'text'}
        rows={multiline ? 3 : undefined}
        aria-label={label}
        value={text}
        maxLength={maxLength}
        placeholder={placeholder}
        onChange={(event) => setText(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (!multiline && event.key === 'Enter') event.currentTarget.blur();
        }}
        className={`w-full rounded border ${controlBorder(overridden)} bg-gray-900 px-2.5 py-1.5 text-sm text-gray-100 focus:border-blue-500 focus:outline-none`}
      />
    </Field>
  );
}

export function partFinishOptions(room, settings, partKey, kind) {
  const choices = finishGroupOptions(settings, 'part');
  if (kind === 'cabinet' || !choices.options.length) return choices;
  const part = roomParts(room, settings).find((item) => item.key === partKey) ?? { key: partKey, kind };
  const { group } = itemFinishGroup({ ...room, reportParts: undefined }, settings, part);
  return { ...choices, inherit: { id: group?.id ?? null, text: `Inherit (${group ? finishGroupText(group, settings.materials) : 'none'})` } };
}

export default function PartReportFields({ room, partKey, kind, settings, autoName }) {
  const dispatch = useDispatch();
  const entry = room.reportParts?.[partKey] ?? {};
  const vendorRules = useMemo(() => withBuildCache(() => {
    const vendors = roomVendors(room, settings);
    const resolved = vendors.part(partKey);
    const ruleText = resolved?.byRule?.name ?? 'none';
    const forms = resolved?.forms;
    if (kind !== 'cabinet') return { ruleText, forms, frontRuleText: null };
    const part = roomParts(room, settings).find(({ key }) => key === partKey);
    if (!part) return { ruleText, forms, frontRuleText: null };
    const { wall, run, scene } = itemFacts(room, settings)(part);
    const details = runDoorDetails(room, wall, run, settings, scene).parts;
    const layout = scene.faceLayouts.get(partKey);
    const returnDetails = layout?.corner?.kind === 90 && layout.cornerReturn?.legB
      ? cornerLegBDetails(room, wall, run, settings, partKey, layout).doorDetails.parts : [];
    const fronts = [...details, ...returnDetails]
      .filter(({ kind, pieceId }) => kind === 'face' && pieceId === partKey);
    const names = [...new Set(fronts.map((front) => vendors.front(partKey, front).byRule?.name ?? 'none'))];
    return { ruleText, forms, frontRuleText: names.length ? names.join(', ') : null };
  }, room), [room, partKey, kind, settings]);
  const finishOptions = useMemo(() => partFinishOptions(room, settings, partKey, kind),
    [room, settings, partKey, kind]);
  const sheet = useMemo(() => withBuildCache(() => {
    const part = roomParts(room, settings).find(({ key }) => key === partKey);
    return part ? cabinetOrderSheetPart(part, itemFacts(room, settings)(part), {
      room, settings, vendors: roomVendors(room, settings),
    }) : null;
  }, room), [room, settings, partKey]);
  const commit = (field, value) => dispatch(setReportPartField({
    roomId: room.id, key: partKey, field, value,
  }));
  const textField = (field, label, maxLength, placeholder) => (
    <ReportTextField
      key={`${room.id}:${partKey}:${field}`}
      label={label}
      value={entry[field] ?? ''}
      maxLength={maxLength}
      placeholder={placeholder}
      overridden={field !== 'note' && Boolean(entry[field])}
      onCommit={(value) => commit(field, value)}
    />
  );

  return (
    <div className="space-y-2">
      {kind === 'cabinet' && textField('name', 'Name', 60, autoName ?? '')}
      {kind !== 'cabinet' && finishOptions.options.length > 0 && (
        <FinishGroupPick
          value={entry.finishGroupId}
          options={finishOptions}
          onChange={(groupId) => dispatch(setPartFinishGroup({ roomId: room.id, key: partKey, groupId }))}
        />
      )}
      <VendorPick
        label={kind === 'cabinet' ? 'Box from' : 'Order from'}
        value={entry.vendorId}
        vendors={settings.vendors}
        forms={vendorRules.forms}
        ruleText={vendorRules.ruleText}
        onChange={(value) => commit('vendorId', value)}
      />
      {sheet && textField('banding', 'Banding', 40, sheet.banding ?? '')}
      {sheet && kind === 'shelf' && (
        <Field label="Shelf fold">
          <Select
            aria-label="Shelf fold"
            value={entry.shelfFold ?? ''}
            onChange={(event) => commit('shelfFold', event.target.value || null)}
            overridden={entry.shelfFold === 'l'}
          >
            <option value="">Wrapped</option>
            <option value="l">L-shape</option>
          </Select>
        </Field>
      )}
      {vendorRules.frontRuleText !== null && (
        <VendorPick
          label="Doors from"
          value={entry.frontVendorId}
          vendors={settings.vendors}
          forms={FRONT_FORMS}
          ruleText={vendorRules.frontRuleText}
          onChange={(value) => commit('frontVendorId', value)}
        />
      )}
      {textField('note', 'Note', 200)}
    </div>
  );
}
