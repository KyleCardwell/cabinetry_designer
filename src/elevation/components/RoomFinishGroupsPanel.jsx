import { useDispatch, useSelector } from 'react-redux';
import { boxPickOptions } from '../model/boxMaterials.js';
import { finishGroupLevels, finishGroupOptions, finishGroupText, resolveFinishGroup } from '../model/finishGroups.js';
import { setBoxMaterialPick, setFinishGroupPick } from '../store/elevationSlice.js';
import { selectSettings } from '../store/selectors.js';
import PanelSection from './panel/PanelSection.jsx';
import FinishGroupPick from './properties/FinishGroupPick.jsx';
import BoxMaterialPick, { boxFinishPlaceholder } from './properties/BoxMaterialPick.jsx';

export default function RoomFinishGroupsPanel() {
  const dispatch = useDispatch();
  const { rooms, activeRoomId } = useSelector((state) => state.elevation);
  const settings = useSelector(selectSettings);
  const room = rooms.find((candidate) => candidate.id === activeRoomId);
  const layers = settings.layerFinishGroups ?? [];
  const boxOptions = boxPickOptions(settings, 'room', { room });
  if (!room || (!layers.length && !boxOptions.options.length && settings.materials?.length > 0)) return null;
  const options = finishGroupOptions(settings, 'room');
  const removedDefaults = resolveFinishGroup(settings, finishGroupLevels({ room })).warnings
    .filter(({ code, level }) => code === 'finish-group-unknown' && ['phase', 'project'].includes(level));

  return (
    <PanelSection id="left.finishGroups" title="Materials" level={2}>
      <div className="space-y-3">
        <BoxMaterialPick value={room.boxMaterial} choices={boxOptions}
          finishPlaceholder={boxFinishPlaceholder(room.boxMaterial, settings, room)}
          onChange={(pick) => dispatch(setBoxMaterialPick({ roomId: room.id, level: 'room', pick }))} />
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
        {removedDefaults.map(({ level }) => (
          <p key={level} className="text-xs text-amber-300">
            The {level}&apos;s default finish group was removed. Pick another in {level === 'phase' ? 'Phase' : 'Project'} settings on the project page.
          </p>
        ))}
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
