import { Rect } from 'react-konva';
import { wallRectToScreen } from '../canvas/transform.js';
import { wallItems } from '../model/wallItems.js';

export default function WallItemShapes({ room, wall, settings, transform, selectedItemId, onSelect }) {
  return wallItems(room, wall, wall.side ?? 'front', settings).map(({ item, elevation }) => (
    <Rect
      key={item.id}
      {...wallRectToScreen(elevation.bounds, transform)}
      fill="rgba(0, 0, 0, 0.001)"
      stroke={selectedItemId === item.id ? '#f8fafc' : undefined}
      strokeWidth={2}
      strokeEnabled={selectedItemId === item.id}
      listening={Boolean(onSelect)}
      onClick={(event) => {
        event.cancelBubble = true;
        onSelect?.();
      }}
    />
  ));
}
