import { useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { selectSettings } from '../store/selectors.js';
import { findDoorDesign, LAYER_STYLE_PREFIX } from '../model/doorStyles.js';
import { layerPickOptions, layerStyleUses } from '../model/doorStyleEdits.js';
import { doorStyleProfileLines } from '../model/sectionProfiles.js';
import { formatInches } from '../model/units.js';
import { Badge, Button, Card, ConfirmBox } from '../../ui/index.js';
import {
  addLayerDoorStyle,
  deleteLayerDoorStyle,
  setLayerDoorStylePick,
  updateLayerDoorStyle,
} from '../store/elevationSlice.js';
import DoorStyleEditor from './DoorStyleEditor.jsx';
import DoorStyleThumbnail from './DoorStyleThumbnail.jsx';
import DoorStylePicks from './properties/DoorStylePicks.jsx';

const USE_LABELS = { door: 'Doors', drawer_front: 'Drawer fronts', panel: 'Panels' };

function DoorStyleCard({ style, level, settings, uses = [], actions, children }) {
  const design = findDoorDesign(style.designId, settings.doorDesigns);
  return (
    <Card
      media={(
        <div className="flex items-center gap-2 text-xs text-gray-400">
          <DoorStyleThumbnail style={style} design={design} />
          <span className="w-10 whitespace-nowrap">{formatInches(style.thickness)}</span>
        </div>
      )}
      title={`${LAYER_STYLE_PREFIX[level]} ${style.label} · ${design?.code ?? style.designId}`}
      badges={style.verify === true && <Badge tone="danger">Verify</Badge>}
      detail={(
        <div className="space-y-1">
          {style.name && <p>{style.name}</p>}
          {doorStyleProfileLines(style, design, settings.sectionProfiles).map(({ key, label, name, problem }) => (
            <p key={key}>{label}: <span className={problem ? 'text-amber-300' : 'text-gray-200'}>{name}</span></p>
          ))}
          {uses.length > 0 && (
            <div className="flex flex-wrap gap-2 pt-1">
              {uses.map((partType) => <Badge key={partType} tone="set">{USE_LABELS[partType]}</Badge>)}
            </div>
          )}
        </div>
      )}
      actions={actions}
    >
      {children}
    </Card>
  );
}

export default function LayerDoorStylesSection({ level }) {
  const dispatch = useDispatch();
  const settings = useSelector(selectSettings);
  const layer = useSelector((state) => state.elevation.layers[level]);
  const project = useSelector((state) => state.elevation.layers.project);
  const [editingId, setEditingId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  const styles = layer?.values?.doorStyles ?? [];
  const title = level === 'project' ? 'Project' : 'Phase';
  const uses = layerStyleUses(settings, level, layer?.values);
  const projectStyles = project?.values?.doorStyles ?? [];
  const addStyle = (baseId = 'default') => {
    const action = addLayerDoorStyle({ level, baseId });
    dispatch(action);
    setEditingId(action.payload.id);
  };

  return (
    <section className="space-y-3" aria-label={`${title} door styles`}>
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-sm font-semibold text-gray-300">Door styles</h3>
        <Button size="sm" onClick={() => addStyle()}>Add</Button>
      </div>
      <div className="space-y-2">
        <p className="text-xs font-semibold text-gray-400">Used for</p>
        <DoorStylePicks
          settings={settings}
          node={layer?.values}
          label={title}
          columns={3}
          optionsFor={(_room, currentSettings, partType) => layerPickOptions(currentSettings, level, partType)}
          onChange={(key, styleId) => dispatch(setLayerDoorStylePick({ level, key, styleId }))}
        />
      </div>
      {styles.map((style) => {
        const label = `${LAYER_STYLE_PREFIX[level]} ${style.label}`;
        return (
          <DoorStyleCard
            key={style.id}
            style={style}
            level={level}
            settings={settings}
            uses={uses[style.id]}
            actions={(
              <>
                <Button size="sm" onClick={() => setEditingId(style.id)}>Edit</Button>
                <Button size="sm" onClick={() => addStyle(style.id)}>Copy</Button>
                <Button size="sm" onClick={() => setDeletingId(style.id)}>Delete</Button>
              </>
            )}
          >
            {deletingId === style.id && (
              <ConfirmBox
                label={`Delete ${label}`}
                onConfirm={() => {
                  dispatch(deleteLayerDoorStyle({ level, styleId: style.id }));
                  setDeletingId(null);
                }}
                onCancel={() => setDeletingId(null)}
              >
                Rooms that picked {label} will use the next default and show &quot;Style is missing&quot;. Delete {label}?
              </ConfirmBox>
            )}
          </DoorStyleCard>
        );
      })}
      {level === 'phase' && projectStyles.length > 0 && (
        <div className="space-y-3">
          <h4 className="text-xs font-semibold text-gray-400">From project</h4>
          {projectStyles.map((style) => (
            <DoorStyleCard
              key={style.id}
              style={style}
              level="project"
              settings={settings}
              uses={uses[style.id]}
              actions={<Button size="sm" onClick={() => addStyle(style.id)}>Copy to phase</Button>}
            />
          ))}
        </div>
      )}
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
