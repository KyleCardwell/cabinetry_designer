import { useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { selectSettings } from '../store/selectors.js';
import { doorDrawing } from '../model/doorDetails.js';
import { findDoorDesign } from '../model/doorStyles.js';
import { doorStyleUses, pickOptions } from '../model/doorStyleEdits.js';
import { formatInches } from '../model/units.js';
import { addDoorStyle, deleteDoorStyle, setDoorStylePick, setRoomDoorDrawing, updateDoorStyle } from '../store/elevationSlice.js';
import DoorStyleEditor from './DoorStyleEditor.jsx';
import DoorStyleThumbnail from './DoorStyleThumbnail.jsx';
import PanelSection from './panel/PanelSection.jsx';
import DoorStylePicks from './properties/DoorStylePicks.jsx';

const SELECT_CLASS = 'w-full rounded border border-gray-600 bg-gray-900 px-2.5 py-1.5 text-sm text-gray-100 focus:border-blue-500 focus:outline-none';
const BUTTON_CLASS = 'rounded border border-gray-600 px-2.5 py-1.5 text-xs text-gray-200 hover:bg-gray-700';

function RoomDoorStylesContent({ room, settings }) {
  const dispatch = useDispatch();
  const [baseId, setBaseId] = useState('default');
  const [deleting, setDeleting] = useState(null);
  const [editingId, setEditingId] = useState(null);
  const styles = room.doorStyles ?? [];
  const { inherit, options } = pickOptions(room, settings, 'door', []);
  const selectedBase = options.some((option) => option.id === baseId) ? baseId : 'default';

  return (
    <PanelSection id="left.doorStyles" title="Door styles" level={2}>
      <div className="space-y-3">
        <label className="flex items-center gap-2 text-xs text-gray-300">
          <input
            type="checkbox"
            checked={doorDrawing(room).details}
            onChange={(event) => dispatch(setRoomDoorDrawing({ roomId: room.id, doorDetails: event.target.checked }))}
            aria-label="Draw door details"
          />
          Draw door details
        </label>
        <label className="flex items-center gap-2 text-xs text-gray-300">
          <input
            type="checkbox"
            checked={doorDrawing(room).tags}
            onChange={(event) => dispatch(setRoomDoorDrawing({ roomId: room.id, doorStyleTags: event.target.checked }))}
            aria-label="Show style tags"
          />
          Show style tags
        </label>
        <label className="flex items-center gap-2 text-xs text-gray-300">
          <input
            type="checkbox"
            checked={doorDrawing(room).swings}
            onChange={(event) => dispatch(setRoomDoorDrawing({ roomId: room.id, swingMarks: event.target.checked }))}
            aria-label="Show swing marks"
          />
          Show swing marks
        </label>
        <label className="flex items-center gap-2 text-xs text-gray-300">
          <input
            type="checkbox"
            checked={doorDrawing(room).pulls}
            onChange={(event) => dispatch(setRoomDoorDrawing({ roomId: room.id, showPulls: event.target.checked }))}
            aria-label="Show pulls"
          />
          Show pulls
        </label>
        {['phase', 'project'].map((level) => {
          const inheritedStyles = (settings.layerDoorStyles ?? [])
            .filter((entry) => entry.level === level).flatMap(({ node }) => node.doorStyles ?? []);
          const title = level === 'phase' ? 'Phase' : 'Project';
          return inheritedStyles.length > 0 && (
            <div key={level} className="space-y-2 rounded border border-gray-700 p-2">
              <h3 className="text-xs font-semibold text-gray-300">From {level}</h3>
              {inheritedStyles.map((style) => (
                <div key={style.id} className="flex items-center gap-2 text-xs">
                  <DoorStyleThumbnail style={style} design={findDoorDesign(style.designId, settings.doorDesigns)} />
                  <p>
                    <strong className="font-bold">{style.label}</strong>
                    {style.verify === true && <span className="ml-1 text-[10px] text-red-400">Verify</span>}
                    {' · '}{findDoorDesign(style.designId, settings.doorDesigns)?.code ?? style.designId}
                    {' · '}{formatInches(style.thickness)}
                  </p>
                </div>
              ))}
              <p className="text-xs text-gray-400">Edit in {title} settings</p>
            </div>
          );
        })}
        {styles.length === 0 && (
          <p className="text-xs text-gray-400">
            No room door styles yet — {inherit.text}
          </p>
        )}
        {styles.map((style) => {
          const uses = doorStyleUses(room, style.id).length;
          return (
            <div key={style.id} className="space-y-2">
              <div className="flex items-start justify-between gap-2 text-xs">
                <div className="flex min-w-0 items-center gap-2">
                  <DoorStyleThumbnail style={style} design={findDoorDesign(style.designId, settings.doorDesigns)} />
                  <div className="min-w-0 space-y-1">
                    <p>
                      <strong className="font-bold">{style.label}</strong>
                      {style.verify === true && <span className="ml-1 text-[10px] text-red-400">Verify</span>}
                      {' · '}{findDoorDesign(style.designId, settings.doorDesigns)?.code ?? style.designId}
                      {' · '}{formatInches(style.thickness)}
                    </p>
                    {style.name && <p className="break-words text-gray-300">{style.name}</p>}
                    <p className="text-gray-400">{uses ? `${uses} uses` : 'unused'}</p>
                  </div>
                </div>
                <div className="flex gap-2">
                  <button type="button" className={BUTTON_CLASS} onClick={() => setEditingId(style.id)}>
                    Edit
                  </button>
                  <button
                    type="button"
                    className={BUTTON_CLASS}
                    onClick={() => {
                      if (uses === 0) {
                        dispatch(deleteDoorStyle({ roomId: room.id, styleId: style.id }));
                      } else {
                        setDeleting({ styleId: style.id, reassignTo: '' });
                      }
                    }}
                  >
                    Delete
                  </button>
                </div>
              </div>
              {deleting?.styleId === style.id && (
                <div className="space-y-2 rounded border border-gray-700 p-2">
                  <label className="block text-xs text-gray-400">
                    Used {uses} times. Move them to:
                    <select
                      value={deleting.reassignTo}
                      onChange={(event) => setDeleting({ ...deleting, reassignTo: event.target.value })}
                      aria-label={`Move uses of door style ${style.label} to`}
                      className={`mt-1 ${SELECT_CLASS}`}
                    >
                      <option value="">Inherit</option>
                      <option value="default">Team default</option>
                      {options.filter((option) => option.id !== 'default' && option.id !== style.id).map((option) => (
                        <option key={option.id} value={option.id}>{option.text}</option>
                      ))}
                    </select>
                  </label>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      className={BUTTON_CLASS}
                      onClick={() => {
                        dispatch(deleteDoorStyle({
                          roomId: room.id,
                          styleId: style.id,
                          reassignTo: deleting.reassignTo || null,
                        }));
                        setDeleting(null);
                      }}
                    >
                      Delete
                    </button>
                    <button type="button" className={BUTTON_CLASS} onClick={() => setDeleting(null)}>
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
        <div className="flex items-end gap-2">
          <label className="block min-w-0 flex-1 text-xs text-gray-400">
            New from
            <select
              value={selectedBase}
              onChange={(event) => setBaseId(event.target.value)}
              aria-label="New from door style"
              className={`mt-1 ${SELECT_CLASS}`}
            >
              {options.map((option) => (
                <option key={option.id} value={option.id}>{option.text}</option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className={BUTTON_CLASS}
            onClick={() => {
              const action = addDoorStyle({
                roomId: room.id,
                baseId: selectedBase === 'default' ? undefined : selectedBase,
              });
              dispatch(action);
              setEditingId(action.payload.id);
            }}
          >
            New
          </button>
        </div>
        <DoorStylePicks
          room={room}
          settings={settings}
          levelsAbove={[]}
          node={room}
          label="Room"
          onChange={(key, styleId) => dispatch(setDoorStylePick({ roomId: room.id, level: 'room', key, styleId }))}
        />
      </div>
      {styles.some((style) => style.id === editingId) && (
        <DoorStyleEditor
          key={editingId}
          styles={styles}
          styleId={editingId}
          onSave={(style) => dispatch(updateDoorStyle({ roomId: room.id, styleId: editingId, style }))}
          onClose={() => setEditingId(null)}
        />
      )}
    </PanelSection>
  );
}

export default function RoomDoorStylesPanel() {
  const { rooms, activeRoomId } = useSelector((state) => state.elevation);
  const settings = useSelector(selectSettings);
  const room = rooms.find((candidate) => candidate.id === activeRoomId) ?? null;
  if (!room) return null;

  return <RoomDoorStylesContent key={room.id} room={room} settings={settings} />;
}
