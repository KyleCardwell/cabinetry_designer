import { useDispatch, useSelector } from 'react-redux';
import { inheritedChain } from '../store/selectors.js';
import { crownOverlap, resolveProfile, VERIFY_KEYS } from '../model/profile.js';
import { resolveSetting, resolveSettings } from '../model/settingsResolve.js';
import { setLayerSetting } from '../store/elevationSlice.js';
import { CABINET_TYPE_IDS } from '../model/constants.js';
import { runBase } from '../model/furnitureBase.js';
import { moldingProfiles } from '../model/moldingProfiles.js';
import InchInput from './InchInput.jsx';
import Field from './properties/Field.jsx';
import OverrideField from './OverrideField.jsx';
import VerifyCheckbox from './VerifyCheckbox.jsx';
import OverrideInput from './OverrideInput.jsx';
import SettingField, { ownSettingValue } from './SettingField.jsx';
import HeightBands from './HeightBands.jsx';
import { BAND_SETTING_KEYS, bandFieldsFor } from '../model/heightBands.js';

export default function LayerHeightsPanel({ level, fields, filtering = false }) {
  const dispatch = useDispatch();
  const elevation = useSelector((state) => state.elevation);
  const values = elevation.layers[level]?.values ?? {};
  const profileValues = values.defaultProfile ?? {};
  const chain = inheritedChain(elevation, level);
  const inheritedProfile = resolveProfile(resolveSettings(chain));
  const settings = resolveSettings([...chain, { level, values }]);
  const resolvedProfile = resolveProfile(settings);
  const moldings = moldingProfiles(resolvedProfile, settings);
  const base = runBase(null, null, { cabinetTypeId: CABINET_TYPE_IDS.BASE }, settings);
  const overlap = crownOverlap(resolvedProfile);
  const title = level === 'project' ? 'Project' : 'Phase';
  const inheritedSource = (key) => resolveSetting(`defaultProfile.${key}`, chain).source;
  const setProfileValue = (key, value) => dispatch(setLayerSetting({ level, key: `defaultProfile.${key}`, value }));

  const renderField = ({ key, label, type, pickKind: kind }) => {
    if (type === 'setting') return <SettingField settingKey={key} scope={level} />;
    if (type === 'baseKind') return (
      <OverrideInput
        level={level}
        kind="enum"
        label="Base"
        aria-label={`${title} Base`}
        value={profileValues.baseKind ?? null}
        inherited={inheritedProfile.baseKind}
        source={inheritedSource('baseKind')}
        choices={[
          { value: 'toe_kick', label: 'Toe kick' },
          { value: 'furniture_base', label: 'Furniture base' },
        ]}
        onChange={(value) => setProfileValue('baseKind', value)}
      />
    );
    if (type === 'pick') {
      const molding = kind === 'crown' || kind === 'top_mold';
      const pickedId = profileValues[key];
      const flag = VERIFY_KEYS[key];
      const choices = (settings.sectionProfiles ?? []).filter((entry) => entry.kind === kind && !entry.archived);
      const unavailable = pickedId && !(molding && pickedId === 'none') && !choices.some((entry) => entry.id === pickedId);
      const plainLabel = kind === 'light_rail' ? 'Standard' : kind === 'nosing' ? 'None' : kind === 'base_cutout' ? 'Square' : 'Plain';
      const inheritedText = molding && inheritedProfile[key] === 'none' ? 'None'
        : molding && inheritedProfile[key] == null ? 'Not picked' : inheritedProfile[key]
        ? settings.sectionProfiles?.find((entry) => entry.id === inheritedProfile[key])?.name ?? 'Missing profile'
        : plainLabel;
      return (
        <OverrideField
          key={key}
          level={level}
          label={label}
          overridden={molding ? pickedId != null : pickedId !== undefined}
          inheritedText={inheritedText}
          inheritedSource={inheritedSource(key)}
          onReset={() => setProfileValue(key, undefined)}
          note={flag && (!molding || (resolvedProfile[key] != null && resolvedProfile[key] !== 'none')) && (
            <VerifyCheckbox
              ariaLabel={`${title} ${label} verify`}
              setsPick={pickedId !== undefined}
              own={profileValues[flag] === true}
              inherited={inheritedProfile[flag]}
              source={inheritedSource(key)}
              onChange={(checked) => setProfileValue(flag, checked || undefined)}
            />
          )}
        >
          {(borderClass) => <select
            aria-label={`${title} ${label}`}
            value={molding ? pickedId ?? '' : pickedId === null ? 'plain' : pickedId ?? ''}
            onChange={(event) => {
              const value = event.target.value === 'plain' ? null : event.target.value || undefined;
              setProfileValue(key, value);
            }}
            className={`mt-1 w-full rounded border ${borderClass} bg-gray-900 px-2.5 py-1.5 text-sm text-gray-100 focus:border-blue-500 focus:outline-none`}
          >
            <option value="">{`Inherit (${inheritedText})`}</option>
            {molding ? <option value="none">None</option> : <option value="plain">{plainLabel}</option>}
            {choices.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
            {unavailable && <option value={pickedId} disabled>{settings.sectionProfiles?.find((entry) => entry.id === pickedId)?.name ?? 'Missing profile'} (unavailable)</option>}
          </select>}
        </OverrideField>
      );
    }
    const fromProfile = (key === 'crownHeight' && Boolean(moldings.crown))
      || (key === 'topMoldHeight' && Boolean(moldings.topMold && !moldings.topMold.profile.stretch));
    const none = (key === 'crownHeight' && resolvedProfile.crownProfileId === 'none')
      || (key === 'topMoldHeight' && resolvedProfile.topMoldProfileId === 'none');
    return fromProfile || none ? (
      <Field key={key} label={label} tag={fromProfile ? 'profile' : undefined}>
        <InchInput
          value={resolvedProfile[key]}
          readOnly
          onCommit={() => undefined}
          aria-label={`${title} ${label}`}
          className="mt-1"
        />
      </Field>
    ) : (
      <OverrideInput
        key={key}
        level={level}
        kind="number"
        readOnly={false}
        label={label}
        aria-label={`${title} ${label}`}
        value={profileValues[key] ?? null}
        inherited={inheritedProfile[key]}
        source={inheritedSource(key)}
        onChange={(value) => key === 'furnitureBaseProud' && value !== null && value < 0 ? false : setProfileValue(key, value)}
      />
    );
  };

  return (
    <HeightBands
      level={level}
      fields={fields ?? bandFieldsFor(level, { furnitureBase: resolvedProfile.baseKind === 'furniture_base' })}
      forceOpen={filtering}
      renderField={renderField}
      isSet={(key) => BAND_SETTING_KEYS.includes(key)
        ? ownSettingValue(values, key) !== null
        : profileValues[key] !== undefined}
      warnings={[...moldings.warnings, ...base.warnings]}
      overlap={overlap}
    />
  );
}
