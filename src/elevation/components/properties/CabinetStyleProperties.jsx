import { useDispatch } from 'react-redux';
import { boxMaterialLevels, boxMaterialOptions, interiorMaterialOptions } from '../../model/boxMaterials.js';
import { finishGroupLevels, finishGroupOptions } from '../../model/finishGroups.js';
import { gridLeaves } from '../../model/grid.js';
import {
  CABINET_PURPOSES,
  REVEAL_KEYS,
  REVEAL_SOURCE_LABELS,
  formatInches,
  isInsetStyle,
  resolveStyle,
} from '../../model/index.js';
import { setBoxMaterialPick, setCabinetInteriorMaterial, setCabinetPullHeight, setCabinetPurpose, setDoorStylePick, setFinishGroupPick, setPullPick, setItemReveals, setItemStyle } from '../../store/elevationSlice.js';
import { BoxMaterialPick } from '../LayerBoxMaterialField.jsx';
import InchInput from '../InchInput.jsx';
import PanelSection from '../panel/PanelSection.jsx';
import DoorStylePicks from './DoorStylePicks.jsx';
import FinishGroupPick from './FinishGroupPick.jsx';
import InteriorMaterialPick from './InteriorMaterialPick.jsx';
import Field from './Field.jsx';
import PullPicks from './PullPicks.jsx';
import StyleFields from './StyleFields.jsx';

const REVEAL_STEP = 1 / 32;

const REVEAL_LABELS = {
  top: 'Top',
  bottom: 'Bottom',
  left: 'Left',
  right: 'Right',
  horizontal: 'Between stacked',
  vertical: 'Between side by side',
};

// `faceLayout` is this cabinet's entry from runFaceLayouts (faces, style, reveals).
export default function CabinetStyleProperties({ room, wall, run, item, itemIds = [item.id], settings, faceLayout }) {
  const dispatch = useDispatch();
  const at = { wallId: wall.id, runId: run.id, itemIds: [item.id] };
  const pullTargets = { ...at, itemIds };
  const manual = item.reveals ?? {};
  const { values, sources } = faceLayout.reveals;
  const cabinets = (run.grid ? gridLeaves(run.grid) : [])
    .filter((leaf) => leaf.kind === 'cabinet' && itemIds.includes(leaf.id));
  const finishValue = cabinets[0]?.finishGroupId ?? null;
  const mixedFinish = cabinets.some((cabinet) => (cabinet.finishGroupId ?? null) !== finishValue);
  const finishOptions = finishGroupOptions(settings, 'cabinet', { levels: finishGroupLevels({ room, run }) });
  const boxValue = cabinets[0]?.boxMaterial;
  const mixedBoxes = cabinets.some((cabinet) =>
    (cabinet.boxMaterial?.materialId ?? null) !== (boxValue?.materialId ?? null)
    || (cabinet.boxMaterial?.color ?? null) !== (boxValue?.color ?? null));
  const boxOptions = boxMaterialOptions(settings, 'cabinet', { levels: boxMaterialLevels({ room }) });
  const interiorValue = cabinets[0]?.interiorMaterial ?? null;
  const mixedInteriors = cabinets.some((cabinet) =>
    ['kind', 'finishGroupId', 'materialId', 'color'].some((key) =>
      (cabinet.interiorMaterial?.[key] ?? null) !== (interiorValue?.[key] ?? null)));
  const interiorChoices = interiorMaterialOptions(settings, { room, run, cabinet: item });

  const setReveal = (key, value) => {
    dispatch(setItemReveals({ ...at, reveals: { ...manual, [key]: value } }));
    return true;
  };

  const overrideCount = Object.values(item.style ?? {}).filter((value) => value != null).length
    + ['doorStyleId', 'drawerFrontStyleId', 'panelStyleId', 'finishGroupId', 'doorPullId', 'drawerPullId']
      .filter((key) => item[key] != null).length;

  return (
    <PanelSection id="piece.style" title="Cabinet style" badge={overrideCount}>
      <div className="space-y-3">
        <Field label="Purpose">
          <select
            value={item.purpose ?? ''}
            onChange={(event) => dispatch(setCabinetPurpose({
              ...pullTargets, purpose: event.target.value || null,
            }))}
            aria-label="Cabinet purpose"
            className="w-full rounded border border-gray-600 bg-gray-900 px-2.5 py-1.5 text-sm text-gray-100 focus:border-blue-500 focus:outline-none"
          >
            <option value="">None</option>
            {CABINET_PURPOSES.map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
        </Field>
        <StyleFields
          label="Cabinet"
          level="Cabinet"
          inheritedFrom="Run"
          value={item.style}
          inherited={resolveStyle(settings, room, run)}
          onChange={(style) => dispatch(setItemStyle({ ...at, style }))}
        />
        <DoorStylePicks
          room={room}
          settings={settings}
          node={item}
          levelsAbove={[
            { level: 'run', node: run },
            { level: 'wall', node: wall },
            { level: 'room', node: room },
          ]}
          label="Cabinet"
          onChange={(key, styleId) => dispatch(setDoorStylePick({
            level: 'cabinet', wallId: wall.id, runId: run.id, itemIds: [item.id], key, styleId,
          }))}
        />
        {finishOptions.options.length > 0 && (
          <FinishGroupPick
            value={finishValue}
            mixed={mixedFinish}
            options={finishOptions}
            onChange={(groupId) => dispatch(setFinishGroupPick({
              roomId: room.id, level: 'cabinet', ...pullTargets, groupId,
            }))}
          />
        )}
        <BoxMaterialPick value={boxValue} mixed={mixedBoxes} materials={settings.materials} options={boxOptions}
          onChange={(pick) => dispatch(setBoxMaterialPick({
            roomId: room.id, level: 'cabinet', ...pullTargets, ...pick,
          }))} />
        <InteriorMaterialPick label="Interior" value={interiorValue} mixed={mixedInteriors} choices={interiorChoices}
          onChange={(value) => dispatch(setCabinetInteriorMaterial({
            roomId: room.id, ...pullTargets, value,
          }))} />
        <PullPicks
          settings={settings}
          node={item}
          levelsAbove={[{ level: 'run', node: run }, { level: 'wall', node: wall }]}
          label="Cabinet"
          pullHeight={item.pullHeight ?? null}
          onPullHeightChange={(value) => dispatch(setCabinetPullHeight({ ...pullTargets, value }))}
          onChange={(key, pullId) => dispatch(setPullPick({
            roomId: room.id, level: 'cabinet', ...pullTargets, key, pullId,
          }))}
        />
        {isInsetStyle(faceLayout.style) && faceLayout.box && (
          <p className="text-xs text-gray-400">
            {`Box ${formatInches(faceLayout.box.width)} wide`}
          </p>
        )}

        <div className="space-y-1.5">
          <p className="text-xs text-gray-400">Reveals (blank = automatic)</p>
          {REVEAL_KEYS.map((key) => (
            <div key={key} className="grid grid-cols-[1fr_5rem] items-center gap-2 text-xs">
              <span className="text-gray-400">
                {REVEAL_LABELS[key]}
                <span className="ml-1 text-gray-500">
                  {formatInches(values[key], REVEAL_STEP)} · {REVEAL_SOURCE_LABELS[sources[key]]}
                </span>
              </span>
              <InchInput
                value={manual[key] ?? null}
                allowBlank
                displayStep={REVEAL_STEP}
                onCommit={(next) => setReveal(key, next)}
                aria-label={`Manual ${REVEAL_LABELS[key]} reveal`}
              />
            </div>
          ))}
        </div>
      </div>
    </PanelSection>
  );
}
