import { v4 as uuid } from 'uuid';
import { wallItems } from '../../model/wallItems.js';
import { wallSideFrame } from '../../model/wallSides.js';
import PanelSection from '../panel/PanelSection.jsx';
import { WallItemFields } from './WallItemProperties.jsx';
import WarningsList from './WarningsList.jsx';

export default function WallItemsSection({ room, wall, settings, onAdd, onUpdate, onRemove }) {
  const source = wall.sideSource ?? wall;
  const side = wall.side ?? 'front';
  const shapes = (settings.shapes ?? []).filter((shape) => shape.kind === 'fixture' && !shape.archived);
  const toilet = shapes.find(({ name }) => name.toLowerCase() === 'toilet') ?? shapes[0];
  const warnings = ['front', 'back'].flatMap((face) => wallItems(room, source, face, settings).warnings);
  return (
    <PanelSection id="wall.items" title="Wall items" level={2}>
      <button type="button" disabled={!toilet}
        title={!toilet ? 'Add a Plumbing fixture shape first (Shapes → Add starter fixtures).' : undefined}
        onClick={() => {
          if (!toilet) return;
          onAdd({
            id: uuid(), shapeId: toilet.id, from: 'left',
            x: wallSideFrame(room, source, side).length / 2, z: 0, gap: 1,
            ...(side === 'back' ? { wallSide: 'back' } : {}),
          });
        }}
        className="rounded bg-blue-700 px-2.5 py-1.5 text-xs text-white hover:bg-blue-600 disabled:opacity-40">
        Add toilet
      </button>
      <div className="mt-2 space-y-2.5">
        {(source.items ?? []).map((item) => (
          <WallItemFields key={item.id} room={room} wall={source} item={item} shapes={shapes} settings={settings}
            onUpdate={onUpdate} onRemove={onRemove} />
        ))}
        {warnings.length > 0 && <WarningsList layout={{ errors: [], warnings }} room={room} />}
      </div>
    </PanelSection>
  );
}
