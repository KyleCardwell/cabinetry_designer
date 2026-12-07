import { useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { selectSettings } from '../store/selectors.js';
import { findDoorDesign, LAYER_STYLE_PREFIX } from '../model/doorStyles.js';
import { layerPickOptions } from '../model/doorStyleEdits.js';
import { formatInches } from '../model/units.js';
import {
  addLayerDoorStyle,
  deleteLayerDoorStyle,
  setLayerDoorStylePick,
  updateLayerDoorStyle,
} from '../store/elevationSlice.js';
import DoorStyleEditor from './DoorStyleEditor.jsx';
import DoorStylePicks from './properties/DoorStylePicks.jsx';

const SELECT_CLASS = 'w-full rounded border border-gray-600 bg-gray-900 px-2.5 py-1.5 text-sm text-gray-100 focus:border-blue-500 focus:outline-none';
const BUTTON_CLASS = 'rounded border border-gray-600 px-2.5 py-1.5 text-xs text-gray-200 hover:bg-gray-700';

export default function LayerDoorStylesSection({ level }) {
  const dispatch = useDispatch();
  const settings = useSelector(selectSettings);
  const layer = useSelector((state) => state.elevation.layers[level]);
  const [baseId, setBaseId] = useState('default');
  const [editingId, setEditingId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  const styles = layer?.values?.doorStyles ?? [];
  const title = level === 'project' ? 'Project' : 'Phase';
  const { options } = layerPickOptions(settings, level, 'door');
  const selectedBase = options.some((option) => option.id === baseId) ? baseId : 'default';

  return (
    <section className="space-y-3 border-t border-gray-700 pt-4" aria-label={`${title} door styles`}>
      <h3 className="text-sm font-semibold text-gray-300">Door styles</h3>
      {styles.map((style) => {
        const label = `${LAYER_STYLE_PREFIX[level]} ${style.label}`;
        return (
          <div key={style.id} className="space-y-2">
            <div className="flex items-start justify-between gap-2 text-xs">
              <p>
                <strong className="font-bold">{label}</strong>
                {style.verify === true && <span className="ml-1 text-[10px] text-red-400">Verify</span>}
                {' · '}{findDoorDesign(style.designId, settings.doorDesigns)?.code ?? style.designId}
                {' · '}{formatInches(style.thickness)}
              </p>
              <div className="flex gap-2">
                <button type="button" className={BUTTON_CLASS} onClick={() => setEditingId(style.id)}>Edit</button>
                <button type="button" className={BUTTON_CLASS} onClick={() => setDeletingId(style.id)}>Delete</button>
              </div>
            </div>
            {deletingId === style.id && (
              <div role="alertdialog" aria-label={`Delete ${label}`} className="space-y-2 rounded border border-gray-700 p-2">
                <p className="text-xs text-gray-300">
                  Rooms that picked {label} will use the next default and show &quot;Style is missing&quot;. Delete {label}?
                </p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    className={BUTTON_CLASS}
                    onClick={() => {
                      dispatch(deleteLayerDoorStyle({ level, styleId: style.id }));
                      setDeletingId(null);
                    }}
                  >
                    Delete
                  </button>
                  <button type="button" className={BUTTON_CLASS} onClick={() => setDeletingId(null)}>Cancel</button>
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
            aria-label={`${title} new from door style`}
            className={`mt-1 ${SELECT_CLASS}`}
          >
            {options.map((option) => <option key={option.id} value={option.id}>{option.text}</option>)}
          </select>
        </label>
        <button
          type="button"
          className={BUTTON_CLASS}
          onClick={() => {
            const action = addLayerDoorStyle({ level, baseId: selectedBase });
            dispatch(action);
            setEditingId(action.payload.id);
          }}
        >
          New
        </button>
      </div>
      <DoorStylePicks
        settings={settings}
        node={layer?.values}
        label={title}
        optionsFor={(_room, currentSettings, partType) => layerPickOptions(currentSettings, level, partType)}
        onChange={(key, styleId) => dispatch(setLayerDoorStylePick({ level, key, styleId }))}
      />
      {styles.some((style) => style.id === editingId) && (
        <DoorStyleEditor
          key={editingId}
          styles={styles}
          styleId={editingId}
          onSave={(style) => dispatch(updateLayerDoorStyle({ level, styleId: editingId, style }))}
          onClose={() => setEditingId(null)}
        />
      )}
    </section>
  );
}
