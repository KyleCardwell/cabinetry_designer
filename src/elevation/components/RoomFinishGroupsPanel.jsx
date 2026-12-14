import { useDispatch, useSelector } from 'react-redux';
import { finishGroupOptions, finishGroupText } from '../model/finishGroups.js';
import { findMaterial } from '../model/materials.js';
import { setFinishGroupPick } from '../store/elevationSlice.js';
import { selectSettings } from '../store/selectors.js';
import PanelSection from './panel/PanelSection.jsx';
import FinishGroupPick from './properties/FinishGroupPick.jsx';

export default function RoomFinishGroupsPanel() {
  const dispatch = useDispatch();
  const { rooms, activeRoomId } = useSelector((state) => state.elevation);
  const settings = useSelector(selectSettings);
  const room = rooms.find((candidate) => candidate.id === activeRoomId);
  const layers = settings.layerFinishGroups ?? [];
  if (!room || !layers.length) return null;
  const options = finishGroupOptions(settings, 'room');

  return (
    <PanelSection id="left.finishGroups" title="Finish groups" level={2}>
      <div className="space-y-3">
        {options.options.length > 0 ? (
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
        )}
        {['phase', 'project'].map((level) => {
          const groups = layers.filter((entry) => entry.level === level)
            .flatMap(({ node }) => node.finishGroups ?? []);
          const title = level === 'phase' ? 'Phase' : 'Project';
          return groups.length > 0 && (
            <div key={level} className="space-y-2 rounded border border-gray-700 p-2">
              <h3 className="text-xs font-semibold text-gray-300">From {level}</h3>
              {groups.map((group) => (
                <p key={group.id} className="text-xs">
                  <strong className="font-bold">{finishGroupText(group)}</strong>
                  {[
                    findMaterial(settings.materials, group.materialId)?.name,
                    group.finish,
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
