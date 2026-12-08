import { useDispatch, useSelector } from 'react-redux';
import { crownOverlap, resolveProfile } from '../model/profile.js';
import { updateSettings } from '../store/elevationSlice.js';
import { CABINET_TYPE_IDS } from '../model/constants.js';
import { runBase } from '../model/furnitureBase.js';
import { moldingProfiles } from '../model/moldingProfiles.js';
import InchInput from './InchInput.jsx';
import Field from './properties/Field.jsx';
import SettingField from './SettingField.jsx';
import HeightBands from './HeightBands.jsx';
import { bandFieldsFor } from '../model/heightBands.js';

export default function ShopHeightsPanel({ query = '' }) {
  const dispatch = useDispatch();
  const settings = useSelector((state) => state.elevation.settings);
  const resolvedProfile = resolveProfile(settings);
  const moldings = moldingProfiles(resolvedProfile, settings);
  const base = runBase(null, null, { cabinetTypeId: CABINET_TYPE_IDS.BASE }, settings);
  const overlap = crownOverlap(resolvedProfile);

  const update = (changes) => dispatch(updateSettings(changes));

  const renderField = ({ key, label, type, pickKind: kind }) => {
    if (type === 'setting') return <SettingField settingKey={key} scope="team" />;
    if (type === 'baseKind') return (
      <label className="block text-xs text-gray-400">
        Base
        <select
          aria-label="Default Base"
          value={settings.defaultProfile.baseKind ?? resolvedProfile.baseKind}
          onChange={(event) => {
            const value = event.target.value || undefined;
            update({ defaultProfile: { baseKind: value } });
          }}
          className="mt-1 w-full rounded border border-gray-600 bg-gray-900 px-2.5 py-1.5 text-sm text-gray-100 focus:border-blue-500 focus:outline-none"
        >
          <option value="toe_kick">Toe kick</option>
          <option value="furniture_base">Furniture base</option>
        </select>
      </label>
    );
    if (type === 'pick') {
      const molding = kind === 'crown' || kind === 'top_mold';
      const pickedId = settings.defaultProfile[key];
      const choices = (settings.sectionProfiles ?? []).filter((entry) => entry.kind === kind && !entry.archived);
      const unavailable = pickedId && !(molding && pickedId === 'none') && !choices.some((entry) => entry.id === pickedId);
      return (
        <label key={key} className="block text-xs text-gray-400">
          {label}
          <select
            aria-label={`Default ${label}`}
            value={molding ? pickedId ?? '' : pickedId ?? 'plain'}
            onChange={(event) => {
              const value = event.target.value === 'plain' || (molding && event.target.value === '')
                ? null : event.target.value || undefined;
              update({ defaultProfile: { [key]: value } });
            }}
            className="mt-1 w-full rounded border border-gray-600 bg-gray-900 px-2.5 py-1.5 text-sm text-gray-100 focus:border-blue-500 focus:outline-none"
          >
            {molding ? <>
              <option value="">Pick a profile</option>
              <option value="none">None</option>
            </> : <option value="plain">{kind === 'light_rail' ? 'Standard' : kind === 'nosing' ? 'None' : kind === 'base_cutout' ? 'Square' : 'Plain'}</option>}
            {choices.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
            {unavailable && <option value={pickedId} disabled>{settings.sectionProfiles?.find((entry) => entry.id === pickedId)?.name ?? 'Missing profile'} (unavailable)</option>}
          </select>
        </label>
      );
    }
    const fromProfile = (key === 'crownHeight' && Boolean(moldings.crown))
      || (key === 'topMoldHeight' && Boolean(moldings.topMold && !moldings.topMold.profile.stretch));
    const none = (key === 'crownHeight' && resolvedProfile.crownProfileId === 'none')
      || (key === 'topMoldHeight' && resolvedProfile.topMoldProfileId === 'none');
    return (
      <Field key={key} label={label} tag={fromProfile ? 'profile' : undefined}>
        <InchInput
          value={fromProfile ? resolvedProfile[key] : settings.defaultProfile[key] ?? resolvedProfile[key]}
          readOnly={fromProfile || none}
          onCommit={(value) => fromProfile || none ? undefined : key === 'furnitureBaseProud' && value !== null && value < 0 ? false : update({ defaultProfile: { [key]: value } })}
          aria-label={`Default ${label}`}
          className="mt-1"
        />
      </Field>
    );
  };

  return (
    <HeightBands
      level="shop"
      query={query}
      fields={bandFieldsFor('shop', { furnitureBase: resolvedProfile.baseKind === 'furniture_base' })}
      renderField={renderField}
      warnings={[...moldings.warnings, ...base.warnings]}
      overlap={overlap}
    />
  );
}
