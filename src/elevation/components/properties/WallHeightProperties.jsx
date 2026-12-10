import { useEffect, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { selectRoomInheritedChain, selectSettings } from '../../store/selectors.js';
import { resolveSetting } from '../../model/settingsResolve.js';
import {
  crownOverlap,
  faceCutEnds,
  formatInchesInput,
  landingEndLabel,
  landingRefCreatesCycle,
  landingsOn,
  wallFrame,
  wallEndPanelFramed,
  wallEndPanels,
  wallNumbers,
  wallNumberWarnings,
} from '../../model/index.js';
import { NULL_PROFILE_PICKS, resolveProfile, VERIFY_KEYS } from '../../model/profile.js';
import { roomCrownLines } from '../../model/crownLines.js';
import { formatInches } from '../../model/units.js';
import { cornerAt } from '../../model/corners.js';
import { firstWallBlocker, wallHasCabinets, wallLabel } from '../../model/topology.js';
import { resolveWall } from '../../model/room.js';
import { wallBuiltEnds } from '../../model/wallEndPanels.js';
import { canExtendPast, wallCornerEnd } from '../../plan/cornerLandings.js';
import {
  addWallItem,
  detachWallLanding,
  disconnectWallEndpoint,
  extendPastCorner,
  flipWall,
  makeWallCorner,
  makeWallFirst,
  removeWallItem,
  setDoorStylePick,
  setMessage,
  setPullPick,
  setWallEndPanel,
  setWallLanding,
  setWallCornerAngle,
  setWallCrownLine,
  setWallLength,
  setWallRealEnd,
  setWallTFiller,
  updateWall,
  updateWallItem,
} from '../../store/elevationSlice.js';
import { CABINET_TYPE_IDS } from '../../model/constants.js';
import { runBase } from '../../model/furnitureBase.js';
import { moldingProfiles } from '../../model/moldingProfiles.js';
import InchInput from '../InchInput.jsx';
import { autoInchProps } from '../autoInchProps.js';
import HeightBands from '../HeightBands.jsx';
import { bandFieldsFor } from '../../model/heightBands.js';
import OverrideInput from '../OverrideInput.jsx';
import { controlBorder } from '../overrideHelpers.js';
import DoorStylePicks from './DoorStylePicks.jsx';
import PullPicks from './PullPicks.jsx';
import Field from './Field.jsx';
import VerifyCheckbox from '../VerifyCheckbox.jsx';
import WallEndPanelFields from './WallEndPanelFields.jsx';
import WallEndLegsFields from './WallEndLegsFields.jsx';
import WallItemsSection from './WallItemsSection.jsx';
import StretchInput from './StretchInput.jsx';
import PanelSection from '../panel/PanelSection.jsx';

function CornerAngleField({ label, angle, onCommit }) {
  const shown = String(Math.round(angle * 10) / 10);
  const [text, setText] = useState(shown);
  const edited = useRef(false);
  return (
    <Field label={label} tag="°">
      <input
        type="number"
        min="15"
        max="345"
        step="any"
        value={text}
        aria-label={`${label} angle`}
        onChange={(event) => {
          edited.current = true;
          setText(event.target.value);
        }}
        onBlur={(event) => {
          const value = event.currentTarget.value.trim();
          if (edited.current && value && Number.isFinite(Number(value)) && Number(value) !== angle) {
            onCommit(Number(value));
          }
          edited.current = false;
          setText(shown);
        }}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            edited.current = false;
            setText(shown);
          }
          if (event.key === 'Enter' || event.key === 'Escape') event.currentTarget.blur();
        }}
        className="w-full rounded border border-gray-600 bg-gray-900 px-2.5 py-1.5 text-sm text-gray-100 focus:border-blue-500 focus:outline-none"
      />
    </Field>
  );
}

export default function WallHeightProperties({ room, wall, plan }) {
  const dispatch = useDispatch();
  const inheritedTFiller = { none: 'None', seams: 'Between cabinets', all: 'Every edge' }[room.tFiller ?? 'none'];
  const settings = useSelector(selectSettings);
  const inheritedChain = useSelector(selectRoomInheritedChain);
  const autoNumber = wallNumbers(room).get(wall.id);
  const isWallFirst = wall.numberOverride === 1
    || (wall.numberOverride == null && autoNumber === 1);
  const firstWallBlock = firstWallBlocker(room, wall.id);
  const blockingWall = firstWallBlock && room.walls.find((candidate) => candidate.id === firstWallBlock.wallId);
  const blockingWallLabel = blockingWall && wallLabel(room, { ...blockingWall, name: '' });
  const firstWallHint = firstWallBlock?.code === 'number-taken'
    ? `${blockingWallLabel} is typed as number 1. Clear it first.`
    : firstWallBlock?.code === 'open-chain'
      ? `An open chain numbers from its left end (${blockingWallLabel}).`
      : null;
  const duplicateNumber = wallNumberWarnings(room)
    .some((warning) => warning.wallIds.includes(wall.id));
  const inheritedProfile = resolveProfile(settings, room);
  const resolvedProfile = resolveProfile(settings, room, wall);
  const moldings = moldingProfiles(resolvedProfile, settings);
  const base = runBase(room, wall, { cabinetTypeId: CABINET_TYPE_IDS.BASE }, settings);
  const overlap = crownOverlap(resolvedProfile);
  const crownLines = roomCrownLines(room, settings);
  const mainCrownLine = crownLines[0];
  const heightFields = bandFieldsFor('wall', { furnitureBase: resolvedProfile.baseKind === 'furniture_base' })
    .map((band) => band.id === 'crown' && crownLines.length > 1 ? {
      ...band,
      rows: [[{ key: 'crownLineId', label: 'Crown line', type: 'crownLine' }, ...band.rows[0]], ...band.rows.slice(1)],
    } : band);
  const frame = wallFrame(room, wall);
  const builtEnds = wallBuiltEnds(wall);
  const builtLength = frame.length + builtEnds.start + builtEnds.end;
  const showPlannedLength = settings.runFlex !== 0
    && Math.abs(builtLength - frame.length) > 1e-6;
  const leftFree = !wall.connections?.[frame.leftEndpoint]
    && !wall.landings?.[frame.leftEndpoint];
  const rightFree = !wall.connections?.[frame.rightEndpoint]
    && !wall.landings?.[frame.rightEndpoint];
  const storedWall = wall.sideSource ?? wall;
  const side = wall.side ?? 'front';
  const automaticCutEnds = faceCutEnds(room, storedWall, side, { ignoreOverride: true });
  const framedEnds = new Set(wallEndPanels(room, wall, settings)
    .filter((candidate) => wallEndPanelFramed(wall, candidate))
    .map((candidate) => candidate.endpoint));
  const heightField = (
    <OverrideInput
      kind="number"
      label="Height"
      aria-label="Wall height"
      level="Wall"
      value={wall.profile?.wallHeight ?? null}
      inherited={inheritedProfile.wallHeight}
      source={room.profile?.wallHeight != null
        ? 'Room'
        : resolveSetting('defaultProfile.wallHeight', inheritedChain).source}
      onChange={(height) => dispatch(updateWall({ wallId: wall.id, changes: { height } }))}
    />
  );
  const preferredGrowEnd = leftFree !== rightFree && leftFree ? 'left' : 'right';
  const [growEnd, setGrowEnd] = useState(preferredGrowEnd);

  useEffect(() => {
    setGrowEnd(preferredGrowEnd);
  }, [preferredGrowEnd, wall.id]);

  const updateLength = (length) => {
    if (length <= 0) return false;
    dispatch(setWallLength({ wallId: wall.id, length, growEnd }));
    setGrowEnd(preferredGrowEnd);
    return true;
  };

  const renderHeightField = ({ key, label, type, pickKind: kind }) => {
    if (type === 'crownLine') return (
      <Field label={label}>
        <select
          aria-label="Wall Crown line"
          value={wall.crownLineId ?? ''}
          onChange={(event) => dispatch(setWallCrownLine({ wallId: wall.id, lineId: event.target.value || null }))}
          className="w-full rounded border border-gray-600 bg-gray-900 px-2.5 py-1.5 text-sm text-gray-100 focus:border-blue-500 focus:outline-none"
        >
          <option value="">{`Room default (${mainCrownLine.short} · ${formatInches(mainCrownLine.height)})`}</option>
          {crownLines.map((line) => <option key={line.id} value={line.id}>{`${line.label} · ${formatInches(line.height)}`}</option>)}
        </select>
      </Field>
    );
    // Walls retain their existing override capabilities (no box-height override).
    if (key === 'baseBoxHeight') return null;
    if (type === 'baseKind') return (
      <label className="block text-xs text-gray-400">
        Base
        <select
          aria-label="Wall Base override"
          value={wall.profile.baseKind ?? ''}
          onChange={(event) => {
            const value = event.target.value || undefined;
            dispatch(updateWall({ wallId: wall.id, changes: { profile: { baseKind: value } } }));
          }}
          className="mt-1 w-full rounded border border-gray-600 bg-gray-900 px-2.5 py-1.5 text-sm text-gray-100 focus:border-blue-500 focus:outline-none"
        >
          <option value="">Inherit</option>
          <option value="toe_kick">Toe kick</option>
          <option value="furniture_base">Furniture base</option>
        </select>
      </label>
    );
    if (key === 'furnitureBaseProud') return (
      <label className="block text-xs text-gray-400">
        Base proud
        <InchInput
          aria-label="Wall Base proud override"
          value={wall.profile.furnitureBaseProud ?? null}
          {...autoInchProps({ auto: inheritedProfile.furnitureBaseProud, min: 'nonNegative',
            onCommit: (value) => dispatch(updateWall({ wallId: wall.id, changes: { profile: { furnitureBaseProud: value } } })) })}
          className="mt-1"
        />
      </label>
    );
    if (type === 'pick') {
      const molding = kind === 'crown' || kind === 'top_mold';
      const pickedId = wall.profile[key];
      const flag = VERIFY_KEYS[key];
      const choices = (settings.sectionProfiles ?? []).filter((entry) => entry.kind === kind && !entry.archived);
      const unavailable = pickedId && !(molding && pickedId === 'none') && !choices.some((entry) => entry.id === pickedId);
      const inheritedText = inheritedProfile[key] === 'none' ? 'None'
        : inheritedProfile[key] == null ? 'Not picked'
          : settings.sectionProfiles?.find((entry) => entry.id === inheritedProfile[key])?.name ?? 'Missing profile';
      return (
        <div key={key}>
          <label className="block text-xs text-gray-400">
            {label}
            <select
              aria-label={`Wall ${label} override`}
              value={molding ? pickedId ?? '' : pickedId === null ? 'plain' : pickedId ?? ''}
              onChange={(event) => {
                const value = event.target.value === 'plain' ? null : event.target.value || undefined;
                dispatch(updateWall({ wallId: wall.id, changes: { profile: { [key]: value } } }));
              }}
              className="mt-1 w-full rounded border border-gray-600 bg-gray-900 px-2.5 py-1.5 text-sm text-gray-100 focus:border-blue-500 focus:outline-none"
            >
              <option value="">{molding ? `Inherit (${inheritedText})` : 'Inherit'}</option>
              {molding ? <option value="none">None</option> : <option value="plain">{kind === 'light_rail' ? 'Standard' : kind === 'nosing' ? 'None' : kind === 'base_cutout' ? 'Square' : 'Plain'}</option>}
              {choices.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
              {unavailable && <option value={pickedId} disabled>{settings.sectionProfiles?.find((entry) => entry.id === pickedId)?.name ?? 'Missing profile'} (unavailable)</option>}
            </select>
          </label>
          {flag && (!molding || (resolvedProfile[key] != null && resolvedProfile[key] !== 'none')) && (
            <VerifyCheckbox
              ariaLabel={`Wall ${label} verify`}
              setsPick={pickedId !== undefined && (pickedId !== null || NULL_PROFILE_PICKS.includes(key))}
              own={wall.profile[flag] === true}
              inherited={inheritedProfile[flag]}
              onChange={(checked) => dispatch(updateWall({ wallId: wall.id, changes: { profile: { [flag]: checked || undefined } } }))}
            />
          )}
        </div>
      );
    }
    const fromProfile = (key === 'crownHeight' && Boolean(moldings.crown))
      || (key === 'topMoldHeight' && Boolean(moldings.topMold && !moldings.topMold.profile.stretch));
    const none = (key === 'crownHeight' && resolvedProfile.crownProfileId === 'none')
      || (key === 'topMoldHeight' && resolvedProfile.topMoldProfileId === 'none');
    return (
      <Field key={key} label={label} tag={fromProfile ? 'profile' : undefined}>
        <InchInput
          value={fromProfile ? resolvedProfile[key] : wall.profile[key] ?? null}
          readOnly={fromProfile || none}
          {...autoInchProps({ auto: inheritedProfile[key],
            onCommit: (value) => fromProfile || none ? undefined : dispatch(updateWall({ wallId: wall.id, changes: { profile: { [key]: value } } })) })}
          aria-label={`Wall ${label} override`}
          className="mt-1"
        />
      </Field>
    );
  };

  const [landingMoves, setLandingMoves] = useState({});
  // WL3.1: the amount typed in each corner's Extend past field, applied by its button (blank = 0).
  const [extendDrafts, setExtendDrafts] = useState({});
  useEffect(() => {
    setLandingMoves({});
    setExtendDrafts({});
  }, [wall.id]);
  // Bumped after each corner action so the Extend past inputs show blank again.
  const [extendKey, setExtendKey] = useState(0);
  const cornerBlocks = plan ? [frame.leftEndpoint, frame.rightEndpoint].map((endpoint) => {
    const neighbour = room.walls.find(
      (candidate) => candidate.id === wall.connections?.[endpoint]?.wallId,
    );
    if (!neighbour) return null;
    const neighbourLabel = wallLabel(room, neighbour);
    const label = `Extend past ${neighbourLabel}`;
    const buttonClass = 'w-full rounded bg-gray-700 px-3 py-2 text-sm font-medium text-gray-100 hover:bg-gray-600';
    const afterAction = () => {
      setExtendDrafts({});
      setExtendKey((key) => key + 1);
    };
    return (
      <section key={endpoint} className="space-y-2.5">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-400">
          {`${neighbourLabel} corner`}
        </h3>
        {canExtendPast(room, wall.id, endpoint) ? (
          <>
            <Field key={`${endpoint}-${extendKey}`} label={label}>
              <InchInput
                value={null}
                placeholder="0"
                aria-label={label}
                allowBlank
                onCommit={(amount) => {
                  if (amount !== null && amount < 0) return false;
                  setExtendDrafts((drafts) => ({ ...drafts, [endpoint]: amount }));
                  return true;
                }}
              />
            </Field>
            <button
              type="button"
              onClick={() => {
                dispatch(extendPastCorner({
                  wallId: wall.id, endpoint, amount: extendDrafts[endpoint] ?? 0,
                }));
                afterAction();
              }}
              className={buttonClass}
            >
              Extend past
            </button>
            <p className="text-xs text-gray-500">
              {`${wallLabel(room, wall)} grows past ${neighbourLabel}; ${neighbourLabel} then lands on its face.`}
            </p>
          </>
        ) : (
          <p className="text-xs text-gray-500">
            {`In line with ${neighbourLabel}: there's no corner to extend past.`}
          </p>
        )}
        <button
          type="button"
          onClick={() => {
            dispatch(disconnectWallEndpoint({ wallId: wall.id, endpoint }));
            dispatch(setMessage(
              `${wallLabel(room, wall)} and ${neighbourLabel} are no longer joined. Their ends stay where they were.`,
            ));
            afterAction();
          }}
          className={buttonClass}
        >
          Detach corner
        </button>
        <p className="text-xs text-gray-500">Unjoins the walls. Both ends stay where they are.</p>
      </section>
    );
  }).filter(Boolean) : [];

  const landingFields = [
    ['left', frame.leftEndpoint],
    ['right', frame.rightEndpoint],
  ].map(([side, endpoint]) => {
    const landing = wall.landings?.[endpoint];
    if (!landing) return null;
    const host = room.walls.find((candidate) => candidate.id === landing.wallId);
    if (!host) return null;
    const canMoveHost = landing.ref === 'left' || landing.ref === 'right';
    const move = canMoveHost ? landingMoves[endpoint] ?? 'landed' : 'landed';
    const hostView = resolveWall(room, host, landing.side);
    const referenceWalls = landingsOn(room, hostView)
      .filter((interval) => interval.wallId !== wall.id)
      .map((interval) => room.walls.find(
        (candidate) => candidate.id === interval.wallId,
      ))
      .filter((candidate) => candidate && !landingRefCreatesCycle(
        room,
        wall.id,
        host.id,
        landing.side,
        candidate.id,
      ));
    return (
      <section key={endpoint}>
        <h3 className="mb-3 text-xs font-semibold uppercase tracking-wide text-gray-400">
          {`Lands on ${wallLabel(room, host)} · ${landing.side === 'front' ? 'Front' : 'Back'}`}
        </h3>
        <div className="space-y-2.5">
          <Field label="Measured from">
            <select
              value={landing.ref}
              onChange={(event) => {
                const ref = event.target.value;
                if (ref !== 'left' && ref !== 'right') {
                  setLandingMoves((moves) => ({ ...moves, [endpoint]: 'landed' }));
                }
                dispatch(setWallLanding({ wallId: wall.id, endpoint, ref }));
              }}
              aria-label={`${side} landing measured from`}
              className="w-full rounded border border-gray-600 bg-gray-900 px-2.5 py-1.5 text-sm text-gray-100 focus:border-blue-500 focus:outline-none"
            >
              <option value="left">{landingEndLabel(room, host, landing.side, 'left')}</option>
              <option value="right">{landingEndLabel(room, host, landing.side, 'right')}</option>
              {referenceWalls.map((referenceWall) => (
                <option key={referenceWall.id} value={referenceWall.id}>
                  {wallLabel(room, referenceWall)}
                </option>
              ))}
            </select>
          </Field>
          <Field label="To">
            <select
              value={landing.to}
              onChange={(event) => dispatch(setWallLanding({
                wallId: wall.id,
                endpoint,
                to: event.target.value,
              }))}
              aria-label={`${side} landing measured to`}
              className="w-full rounded border border-gray-600 bg-gray-900 px-2.5 py-1.5 text-sm text-gray-100 focus:border-blue-500 focus:outline-none"
            >
              <option value="near">Near face</option>
              <option value="far">Far face</option>
              <option value="center">Centre</option>
            </select>
          </Field>
          <Field label="Distance">
            <InchInput
              value={landing.offset}
              onCommit={(offset) => dispatch(setWallLanding({
                wallId: wall.id,
                endpoint,
                offset,
                move,
              }))}
              aria-label={`${side} landing distance`}
            />
          </Field>
          <Field label="Moves">
            <select
              value={move}
              onChange={(event) => {
                const value = event.target.value;
                setLandingMoves((moves) => ({ ...moves, [endpoint]: value }));
              }}
              aria-label={`${side} landing moves`}
              className="w-full rounded border border-gray-600 bg-gray-900 px-2.5 py-1.5 text-sm text-gray-100 focus:border-blue-500 focus:outline-none"
            >
              <option value="landed">{wallLabel(room, wall)}</option>
              <option value="host" disabled={!canMoveHost}>{wallLabel(room, host)}</option>
            </select>
          </Field>
          {wallCornerEnd(room, wall.id, endpoint) && (
            <button
              type="button"
              onClick={() => dispatch(makeWallCorner({ wallId: wall.id, endpoint, move }))}
              className="w-full rounded bg-gray-700 px-3 py-2 text-sm font-medium text-gray-100 hover:bg-gray-600"
            >
              Make corner
            </button>
          )}
          <button
            type="button"
            onClick={() => dispatch(detachWallLanding({
              wallId: wall.id,
              endpoint,
            }))}
            className="w-full rounded bg-gray-700 px-3 py-2 text-sm font-medium text-gray-100 hover:bg-gray-600"
          >
            Detach
          </button>
        </div>
      </section>
    );
  });

  return (
    <div className="space-y-5">
      <PanelSection id="wall.main" title="Wall" level={2}>
        <p className="mb-3 text-sm font-medium text-gray-200">{wallLabel(room, wall)}</p>
        <div className="mb-3 grid grid-cols-2 gap-2.5">
          <Field label="Name (optional)">
            <input
              type="text"
              value={wall.name}
              onChange={(event) => dispatch(updateWall({
                wallId: wall.id,
                changes: { name: event.target.value },
              }))}
              aria-label="Wall name"
              className="w-full rounded border border-gray-600 bg-gray-900 px-2.5 py-1.5 text-sm text-gray-100 focus:border-blue-500 focus:outline-none"
            />
          </Field>
          <Field label="Number">
            <input
              type="number"
              min="1"
              step="1"
              value={wall.numberOverride ?? ''}
              placeholder={String(autoNumber ?? '')}
              onChange={(event) => {
                const value = event.target.value;
                if (value === '') {
                  dispatch(updateWall({ wallId: wall.id, changes: { numberOverride: null } }));
                  return;
                }
                const number = Number(value);
                if (Number.isInteger(number) && number > 0) {
                  dispatch(updateWall({ wallId: wall.id, changes: { numberOverride: number } }));
                }
              }}
              aria-label="Wall number"
              className={`w-full rounded border bg-gray-900 px-2.5 py-1.5 text-sm text-gray-100 focus:outline-none ${
                duplicateNumber
                  ? 'border-amber-500 focus:border-amber-400'
                  : 'border-gray-600 focus:border-blue-500'
              }`}
            />
          </Field>
        </div>
        {!isWallFirst && (
          <div className="mb-3 space-y-1">
            <button
              type="button"
              disabled={firstWallBlock !== null}
              title={firstWallHint ?? undefined}
              onClick={() => dispatch(makeWallFirst({ wallId: wall.id }))}
              className="w-full rounded bg-gray-700 px-3 py-2 text-sm font-medium text-gray-100 hover:bg-gray-600 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-gray-700"
            >
              Make this Wall 1
            </button>
            {firstWallHint && <p className="text-xs text-gray-500">{firstWallHint}</p>}
          </div>
        )}
        {!wallHasCabinets(wall) && (
          <label className="mb-3 flex items-center gap-2 text-xs text-gray-300">
            <input
              type="checkbox"
              checked={Boolean(wall.elevationForced)}
              onChange={(event) => dispatch(updateWall({
                wallId: wall.id,
                changes: { elevationForced: event.target.checked },
              }))}
              aria-label="Include in elevations"
            />
            Include in elevations
          </label>
        )}
        {duplicateNumber && (
          <p className="mb-3 text-xs text-amber-400">This wall number is also assigned to another wall.</p>
        )}
        <div className="mb-3">
          <Field label="T-fillers (Euro)">
            <select
              value={wall.tFiller ?? ''}
              onChange={(event) => dispatch(setWallTFiller({
                roomId: room.id,
                wallId: wall.id,
                value: event.target.value || null,
              }))}
              aria-label="Wall T-fillers"
              className={`w-full rounded border ${controlBorder(wall.tFiller != null)} bg-gray-900 px-2.5 py-1.5 text-sm text-gray-100 focus:border-blue-500 focus:outline-none`}
            >
              <option value="">{`Follow room (${inheritedTFiller})`}</option>
              <option value="none">None</option>
              <option value="seams">Between cabinets</option>
              <option value="all">Every edge</option>
            </select>
          </Field>
        </div>
        {plan ? (
          <div className="space-y-2.5">
            <div className="grid grid-cols-2 gap-2.5">
              <div className="col-span-2">
                <StretchInput
                  label="Length"
                  value={wall.length}
                  grow={growEnd}
                  onGrowChange={setGrowEnd}
                  onCommit={updateLength}
                  ariaLabel="Wall length"
                />
                {showPlannedLength && (
                  <p className="mt-1 text-xs text-gray-500">
                    {`Planned ${formatInchesInput(frame.length)} → built ${formatInchesInput(builtLength)}`}
                  </p>
                )}
              </div>
              {['left', 'right'].map((side) => {
                const endpoint = side === 'left' ? frame.leftEndpoint : frame.rightEndpoint;
                const corner = cornerAt(room, wall, side);
                if (corner.type === 'open') return null;
                const angle = corner.type === 'straight' ? 180 : corner.angle;
                return (
                  <CornerAngleField
                    key={`${wall.id}:${endpoint}:${angle}`}
                    label={landingEndLabel(room, wall, 'front', side)}
                    angle={angle}
                    onCommit={(angle) => dispatch(setWallCornerAngle({ wallId: wall.id, endpoint, angle }))}
                  />
                );
              })}
              {heightField}
              <OverrideInput
                kind="number"
                label="Thickness"
                aria-label="Wall thickness"
                level="Wall"
                value={wall.thicknessOverride ?? null}
                inherited={settings.wallThickness}
                source={Object.hasOwn(room.settingsOverrides ?? {}, 'wallThickness')
                  ? 'Room'
                  : resolveSetting('wallThickness', inheritedChain).source}
                onChange={(thickness) => dispatch(updateWall({
                  wallId: wall.id,
                  changes: { thickness },
                }))}
              />
            </div>
            <button
              type="button"
              onClick={() => dispatch(flipWall({ wallId: wall.id }))}
              className="w-full rounded bg-gray-700 px-3 py-2 text-sm font-medium text-gray-100 hover:bg-gray-600"
            >
              Flip interior side
            </button>
          </div>
        ) : (
          <>
            {heightField}
          </>
        )}
        {(leftFree || rightFree) && (
          <div className="space-y-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-400">On drawings</h3>
            {[
              ['Left end', frame.leftEndpoint, leftFree, 'left'],
              ['Right end', frame.rightEndpoint, rightFree, 'right'],
            ].filter(([, , free]) => free).map(([label, endpoint, , endSide]) => {
              const cutOff = automaticCutEnds[endSide];
              const real = storedWall.realEnds?.[endpoint] === true;
              return (
                <div key={endpoint}>
                  <label className={`flex items-center justify-between text-sm ${cutOff || real ? 'text-gray-300' : 'text-gray-500'}`}>
                    {label} — real end
                    <input
                      type="checkbox"
                      checked={real || !cutOff}
                      disabled={!cutOff && !real}
                      onChange={(event) => dispatch(setWallRealEnd({
                        wallId: wall.id,
                        endpoint,
                        real: event.target.checked,
                      }))}
                      aria-label={`${label} real end on drawings`}
                    />
                  </label>
                  {(real || cutOff) && (
                    <p className="mt-1 text-xs text-gray-500">
                      {real ? 'Kept as a real end' : 'Cut off on drawings — no run within 6"'}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </PanelSection>

      {cornerBlocks.length > 0 && (
        <PanelSection id="wall.corners" title="Corners" level={2}>
          <div className="space-y-4">{cornerBlocks}</div>
        </PanelSection>
      )}

      {landingFields.some(Boolean) && (
        <PanelSection id="wall.landings" title="Lands on" level={2} defaultOpen={false}>
          {landingFields}
        </PanelSection>
      )}

      <PanelSection id="wall.endPanels" title="End panels" level={2} defaultOpen={false}>
        <div className="space-y-2.5">
          {[
            ['Left end', frame.leftEndpoint, leftFree],
            ['Right end', frame.rightEndpoint, rightFree],
          ].map(([label, endpoint, free]) => {
            const panel = wall.endPanels?.[endpoint] ?? null;
            return (
              <div
                key={endpoint}
                className="rounded border border-gray-700 bg-gray-900/45 px-3 py-2"
              >
                <label className={`flex items-center justify-between text-sm ${free ? 'text-gray-300' : 'text-gray-500'}`}>
                  {label}
                  <input
                    type="checkbox"
                    checked={Boolean(panel)}
                    disabled={!free}
                    onChange={(event) => dispatch(setWallEndPanel({
                      wallId: wall.id,
                      endpoint,
                      panel: event.target.checked ? { width: null } : null,
                    }))}
                    aria-label={`${label} wall end panel`}
                  />
                </label>
                {!free && (
                  <p className="mt-1 text-xs text-gray-500">Connected — corner</p>
                )}
                {panel && (
                  <div className="mt-2">
                    <WallEndPanelFields
                      room={room}
                      wall={wall}
                      endpoint={endpoint}
                      panel={panel}
                      label={label}
                      framed={framedEnds.has(endpoint)}
                      settings={settings}
                    />
                  </div>
                )}
                {free && <WallEndLegsFields room={room} wall={wall} endpoint={endpoint} label={label} settings={settings} />}
              </div>
            );
          })}
        </div>
      </PanelSection>

      <WallItemsSection room={room} wall={wall} settings={settings}
        onAdd={(item) => dispatch(addWallItem({ wallId: wall.id, item }))}
        onUpdate={(itemId, patch) => dispatch(updateWallItem({ wallId: wall.id, itemId, patch }))}
        onRemove={(itemId) => dispatch(removeWallItem({ wallId: wall.id, itemId }))} />

      <PanelSection id="wall.heights" title="Heights" level={2} defaultOpen={false}>
        <p className="mb-3 text-xs text-gray-500">Blank values inherit from the room.</p>
        <HeightBands
          level="wall"
          fields={heightFields}
          renderField={renderHeightField}
          isSet={(key) => key === 'crownLineId' ? wall.crownLineId !== undefined : wall.profile?.[key] !== undefined}
          warnings={[...moldings.warnings, ...base.warnings]}
          overlap={overlap}
        />
      </PanelSection>

      <PanelSection id="wall.styles" title="Door styles & pulls" level={2} defaultOpen={false}>
        <section>
          <h3 className="mb-3 text-xs font-semibold uppercase tracking-wide text-gray-400">
            Door styles
          </h3>
          <DoorStylePicks
            room={room}
            settings={settings}
            node={room.walls.find((w) => w.id === wall.id)}
            levelsAbove={[{ level: 'room', node: room }]}
            label="Wall"
            onChange={(key, styleId) => dispatch(setDoorStylePick({
              level: 'wall', wallId: wall.id, key, styleId,
            }))}
          />
        </section>
        <PullPicks
          settings={settings}
          node={room.walls.find((candidate) => candidate.id === wall.id)}
          levelsAbove={[]}
          label="Wall"
          onChange={(key, pullId) => dispatch(setPullPick({
            roomId: room.id, level: 'wall', wallId: wall.id, key, pullId,
          }))}
        />
      </PanelSection>
    </div>
  );
}
