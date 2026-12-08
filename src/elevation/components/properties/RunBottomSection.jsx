import PanelSection from '../panel/PanelSection.jsx';
import { useDispatch } from 'react-redux';
import {
  BOTTOM_PART_DOORS,
  BOTTOM_PART_KINDS,
  BOTTOM_PART_LABELS,
  UNCOVERABLE_BOTTOM_PARTS,
  createBottomPart,
  isInsetStyle,
  resolveProfile,
  resolveStyle,
} from '../../model/index.js';
import { resolveLightRail } from '../../model/bottoms.js';
import { setRunBottom } from '../../store/elevationSlice.js';
import InchInput from '../InchInput.jsx';
import { autoInchProps } from '../autoInchProps.js';
import VerifyCheckbox from '../VerifyCheckbox.jsx';
import Field from './Field.jsx';

const SELECT_CLASS = 'w-full rounded border border-gray-600 bg-gray-900 px-2.5 py-1.5 text-sm text-gray-100 focus:border-blue-500 focus:outline-none';
const BUTTON_CLASS = 'rounded bg-gray-700 px-2 py-0.5 text-xs text-gray-200 hover:bg-gray-600 disabled:opacity-40';
const DOORS_LABELS = {
  cover: 'Doors cover it',
  flush: 'Doors stop flush above',
  visible: 'Visible',
};
const FRAME_DOORS_LABELS = {
  cover: 'Frame rail covers it (lights behind)',
  flush: 'Frame hangs below, boxes 0" reveal',
  visible: 'Below the frame',
};

export function LightRailFields({ part, run, profile, settings, frame, onChange }) {
  const resolved = resolveLightRail(profile, settings, run, part);
  const choices = (settings.sectionProfiles ?? []).filter((entry) => entry.kind === 'light_rail' && !entry.archived);
  const unavailable = part.profileId && !choices.some((entry) => entry.id === part.profileId);
  const inherited = resolveLightRail(profile, settings, run, { ...part, profileId: undefined });
  const inheritedName = inherited.picked?.name ?? 'Standard';
  const change = (changes) => {
    const next = { ...part, ...changes };
    for (const key of Object.keys(changes)) if (changes[key] === undefined) delete next[key];
    onChange(next);
  };

  return (
    <div className="space-y-2.5">
      <Field label="Front">
        <select
          aria-label="Light rail front"
          value={resolved.front}
          onChange={(event) => change({ front: event.target.value,
            ...(!frame && event.target.value === 'box' && part.doors === 'flush' ? { doors: 'visible' } : {}) })}
          className={SELECT_CLASS}
        >
          <option value="box">Box</option>
          <option value="faces">Faces (flush light rail)</option>
        </select>
      </Field>
      {resolved.front === 'box' && <Field label="Doors">
        <select
          aria-label="Light rail doors"
          value={part.doors}
          onChange={(event) => change({ doors: event.target.value })}
          className={SELECT_CLASS}
        >
          {(frame ? BOTTOM_PART_DOORS : ['cover', 'visible']).map((doors) => (
            <option key={doors} value={doors}>{frame ? FRAME_DOORS_LABELS[doors] : doors === 'cover' ? 'Cover' : 'Visible'}</option>
          ))}
        </select>
      </Field>}
      <div>
        <Field label="Profile">
          <select
            aria-label="Light rail profile"
            value={part.profileId === null ? 'plain' : part.profileId ?? ''}
            onChange={(event) => change({ profileId: event.target.value === 'plain' ? null : event.target.value || undefined })}
            className={SELECT_CLASS}
          >
            <option value="">{`Inherit (${inheritedName})`}</option>
            <option value="plain">Standard</option>
            {choices.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
            {unavailable && <option value={part.profileId} disabled>{settings.sectionProfiles?.find((entry) => entry.id === part.profileId)?.name ?? 'Missing profile'} (unavailable)</option>}
          </select>
        </Field>
        {part.profileId !== undefined && <VerifyCheckbox
          ariaLabel="Light rail profile verify"
          setsPick
          own={part.verify === true}
          onChange={(checked) => change({ verify: checked || undefined })}
        />}
      </div>
      <Field label="Height">
        <InchInput
          aria-label="Light rail height"
          value={resolved.picked ? undefined : part.height}
          disabled={Boolean(resolved.picked)}
          title={resolved.picked ? 'Set by the profile' : undefined}
          {...autoInchProps({ auto: resolved.height, min: 'positive', onCommit: (value) => change({ height: value ?? undefined }) })}
        />
      </Field>
    </div>
  );
}

export default function RunBottomSection({ room, run, settings, actionBase }) {
  const dispatch = useDispatch();
  const frame = isInsetStyle(resolveStyle(settings, room, run));
  const wall = room.walls.find((entry) => entry.id === actionBase.wallId);
  const profile = resolveProfile(settings, room, wall);
  const parts = run.bottom ?? [];
  const commit = (next) => dispatch(setRunBottom({ ...actionBase, bottom: next }));
  const change = (index, changes) => commit(parts.map((part, at) => (
    at === index ? { ...part, ...changes } : part
  )));
  const move = (index, delta) => {
    const next = [...parts];
    const [part] = next.splice(index, 1);
    next.splice(index + delta, 0, part);
    commit(next);
  };

  return (
    <PanelSection id="run.bottom" title="Below the run">
      <div className="space-y-3">
        {parts.map((part, index) => {
          const label = BOTTOM_PART_LABELS[part.kind];
          return (
            <div key={part.id} className="space-y-2 rounded border border-gray-700 bg-gray-900/45 p-3">
              <div className="flex items-center justify-between text-xs text-gray-300">
                <span>{label}</span>
                <span className="flex gap-1">
                  <button type="button" className={BUTTON_CLASS} disabled={index === 0}
                    onClick={() => move(index, -1)} aria-label={`Move ${label} up`}>↑</button>
                  <button type="button" className={BUTTON_CLASS} disabled={index === parts.length - 1}
                    onClick={() => move(index, 1)} aria-label={`Move ${label} down`}>↓</button>
                  <button type="button" className={BUTTON_CLASS}
                    onClick={() => commit(parts.filter((_, at) => at !== index))}
                    aria-label={`Remove ${label}`}>✕</button>
                </span>
              </div>
              {part.kind === 'light_rail' ? <LightRailFields
                part={part}
                run={run}
                profile={profile}
                settings={settings}
                frame={frame}
                onChange={(next) => commit(parts.map((entry, at) => at === index ? next : entry))}
              /> : <div className="grid grid-cols-2 gap-2.5">
                <Field label="Height">
                  <InchInput
                    value={part.height}
                    onCommit={(value) => {
                      if (!(value > 0)) return false;
                      change(index, { height: value });
                      return true;
                    }}
                    aria-label={`${label} height`}
                  />
                </Field>
                <Field label="Doors">
                  <select
                    value={part.doors}
                    onChange={(event) => change(index, { doors: event.target.value })}
                    aria-label={`${label} doors`}
                    className={SELECT_CLASS}
                  >
                    {BOTTOM_PART_DOORS
                      .filter((doors) => {
                        if (!UNCOVERABLE_BOTTOM_PARTS.includes(part.kind)) return true;
                        if (!frame) return doors !== 'cover';
                        return doors === 'visible' || (doors === 'flush' && part.doors === 'flush');
                      })
                      .map((doors) => (
                        <option key={doors} value={doors}>
                          {(frame ? FRAME_DOORS_LABELS : DOORS_LABELS)[doors]}
                        </option>
                      ))}
                  </select>
                </Field>
              </div>}
            </div>
          );
        })}
        <select
          value=""
          onChange={(event) => {
            if (event.target.value) commit([...parts, createBottomPart(event.target.value, settings)]);
          }}
          aria-label="Add a part below the run"
          className={SELECT_CLASS}
        >
          <option value="">Add a part below…</option>
          {BOTTOM_PART_KINDS.map((kind) => (
            <option key={kind} value={kind}>{BOTTOM_PART_LABELS[kind]}</option>
          ))}
        </select>
        <p className="text-xs text-gray-500">
          {frame
            ? 'Face frame: a covered part makes the bottom rail deeper; "hangs below" drops the whole rail under the doors (light trough). Clearance runs to the lowest part.'
            : 'Listed top to bottom. The bottom reveal follows the parts the doors cover (REV-011). Clearance runs to the lowest part.'}
        </p>
      </div>
    </PanelSection>
  );
}
