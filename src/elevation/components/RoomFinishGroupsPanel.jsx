import { useDispatch, useSelector } from 'react-redux';
import { boxPickOptions, roomBoxMaterial } from '../model/boxMaterials.js';
import { finishGroupLevels, finishGroupOptions, finishGroupText, resolveFinishGroup } from '../model/finishGroups.js';
import { setBoxMaterialPick, setFinishGroupPick } from '../store/elevationSlice.js';
import { selectSettings } from '../store/selectors.js';
import PanelSection from './panel/PanelSection.jsx';
import FinishGroupPick from './properties/FinishGroupPick.jsx';
import BoxMaterialPick, { boxFinishPlaceholder } from './properties/BoxMaterialPick.jsx';

function RemovedDefaults({ what, warnings }) {
  return warnings.filter(({ level }) => ['phase', 'project'].includes(level)).map(({ level }) => (
    <p key={level} className="text-xs text-amber-300">
      The {level}&apos;s default {what} was removed. Pick another in {level === 'phase' ? 'Phase' : 'Project'} settings on the project page.
    </p>
  ));
}

export default function RoomFinishGroupsPanel() {
  const dispatch = useDispatch();
  const { rooms, activeRoomId } = useSelector((state) => state.elevation);
  const settings = useSelector(selectSettings);
  const room = rooms.find((candidate) => candidate.id === activeRoomId);
  const layers = settings.layerFinishGroups ?? [];
  const boxOptions = boxPickOptions(settings, 'room', { room });
  if (!room || (!layers.length && !boxOptions.options.length && settings.materials?.length > 0)) return null;
  const options = finishGroupOptions(settings, 'room');
  const removedGroups = resolveFinishGroup(settings, finishGroupLevels({ room })).warnings
    .filter(({ code }) => code === 'finish-group-unknown');
  // Without the shop's catalog every material would look removed.
  const removedBoxes = settings.materials?.length > 0 ? roomBoxMaterial(room, settings).warnings
    .filter(({ code }) => ['box-material-unknown', 'box-finish-group-unknown'].includes(code)) : [];

  return (
    <PanelSection id="left.finishGroups" title="Materials" level={2}>
      <div className="space-y-3">
        <BoxMaterialPick value={room.boxMaterial} choices={boxOptions}
          finishPlaceholder={boxFinishPlaceholder(room.boxMaterial, settings, room)}
          onChange={(pick) => dispatch(setBoxMaterialPick({ roomId: room.id, level: 'room', pick }))} />
        <RemovedDefaults what="box material" warnings={removedBoxes} />
        {layers.length > 0 && (options.options.length > 0 ? (
          <FinishGroupPick
            label="Room"
            value={room.finishGroupId}
            options={options}
            onChange={(groupId) => dispatch(setFinishGroupPick({ roomId: room.id, level: 'room', groupId }))}
          />
        ) : (
          <p className="text-xs text-gray-400">
            No finish groups yet. Add them in Project or Phase settings on the project page.
          </p>
        ))}
        <RemovedDefaults what="finish group" warnings={removedGroups} />
        {['phase', 'project'].map((level) => {
          const groups = layers.filter((entry) => entry.level === level)
            .flatMap(({ node }) => node.finishGroups ?? []);
          const title = level === 'phase' ? 'Phase' : 'Project';
          return groups.length > 0 && (
            <div key={level} className="space-y-2 rounded border border-gray-700 p-2">
              <h3 className="text-xs font-semibold text-gray-300">From {level}</h3>
              {groups.map((group) => (
                <p key={group.id} className="text-xs">
                  <strong className="font-bold">{finishGroupText(group, settings.materials)}</strong>
                  {[
                    group.grain,
                    group.wireBrushed && 'Wire brushed',
                  ].filter(Boolean).map((detail, index) => <span key={index}> · {detail}</span>)}
                </p>
              ))}
              <p className="text-xs text-gray-400">Edit in {title} settings</p>
            </div>
          );
        })}
      </div>
    </PanelSection>
  );
}
