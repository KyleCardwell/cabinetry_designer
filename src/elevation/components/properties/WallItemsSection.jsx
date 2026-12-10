import { formatInches } from '../../model/units.js';
import { featuresOn, WALL_SIDES } from '../../model/wallSides.js';
import PanelSection from '../panel/PanelSection.jsx';

export default function WallItemsSection({ wall, settings, onSelect }) {
  const items = WALL_SIDES.flatMap((side) => featuresOn('items', wall, side).map((item) => ({ item, side })));
  if (!items.length) return null;

  return (
    <PanelSection id="wall.items" title="Items on this wall" level={2}>
      <p className="mb-2 text-xs text-gray-500">Add items with Items in the toolbar.</p>
      <div className="space-y-1">
        {items.map(({ item, side }) => {
          const name = settings.shapes?.find(({ id }) => id === item.shapeId)?.name ?? 'Item';
          return (
            <button key={item.id} type="button" onClick={() => onSelect(item.id)}
              className="block w-full rounded border border-gray-700 bg-gray-900/45 px-3 py-2 text-left text-xs text-gray-200 hover:bg-gray-700">
              {`${name} · ${side === 'back' ? 'Back' : 'Front'} · ${formatInches(item.x)} from ${item.from}`}
            </button>
          );
        })}
      </div>
    </PanelSection>
  );
}
