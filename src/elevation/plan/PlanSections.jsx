import { useCallback } from 'react';
import { Circle, Group, Line } from 'react-konva';
import { useCursorKeys } from '../canvas/cursor.js';
import { planPointToWallX } from '../model/geometry.js';
import { wallSideFrame, wallSideOf } from '../model/wallSides.js';
import useSectionDrag from '../components/canvas/useSectionDrag.js';
import { roomLineCursor } from './useRoomLineDrag.js';
import { elevationMarkers, MARKER_RADIUS } from './elevationMarkers.js';
import PlanElevationMarker from './PlanElevationMarker.jsx';
import { setActiveEndView } from '../store/elevationSlice.js';

/** The section marker itself receives selection and drag gestures. */
export default function PlanSections({ room, settings, scale, text, selectedSectionId, tool, entry,
  readOnly, dispatch, toWorld, cursor, onSelect }) {
  const cursorKeys = useCursorKeys(cursor);
  const frameFor = useCallback((section) => wallSideFrame(room,
    room.walls.find(({ id }) => id === section.wallId), wallSideOf(section)), [room]);
  const project = useCallback((section, pointer) => planPointToWallX(frameFor(section), toWorld(pointer)),
    [frameFor, toWorld]);
  const dragCursor = useCallback((section) => roomLineCursor(frameFor(section)), [frameFor]);
  const { previewLine, start, click } = useSectionDrag({ room, tool, entry, settings, dispatch,
    project, scale, cursor, onSelect, readOnly, dragCursor });
  if (!room?.sections?.length) return null;
  const previewRoom = previewLine ? { ...room,
    sections: room.sections.map((section) => section.id === previewLine.id ? previewLine : section) } : room;
  const markers = elevationMarkers(previewRoom, settings, scale, text?.dimension ?? 1)
    .filter(({ sectionId }) => sectionId);
  return (
    <Group listening={tool === 'select' && !entry}>
      {markers.map((marker) => {
        const section = room.sections.find(({ id }) => id === marker.sectionId);
        const selected = section.id === selectedSectionId;
        return (
          <Group key={marker.key}
            onPointerDown={(event) => start(section, event, selected)}
            onMouseDown={(event) => { event.cancelBubble = true; }}
            onClick={(event) => click(section.id, event)}
            onTap={(event) => click(section.id, event)}
            onMouseEnter={() => cursorKeys.request(marker.key, selected && !readOnly ? dragCursor(section) : 'pointer')}
            onMouseLeave={() => cursorKeys.release(marker.key)}>
            <PlanElevationMarker point={marker.point} direction={marker.direction}
              letter={marker.letter} line={marker.line} scale={scale} />
            <Line points={[...marker.line.flatMap(({ x, y }) => [x, y]), marker.point.x, marker.point.y]}
              stroke={selected ? '#fde68a' : 'transparent'} strokeWidth={(selected ? 2 : 1) / scale}
              dash={[12 / scale, 4 / scale, 3 / scale, 4 / scale]} hitStrokeWidth={10 / scale} />
            <Circle x={marker.point.x} y={marker.point.y} radius={MARKER_RADIUS / scale} fill="transparent"
              onPointerDown={(event) => { event.cancelBubble = true; }}
              onClick={(event) => { event.cancelBubble = true; dispatch(setActiveEndView(marker.key)); }}
              onTap={(event) => { event.cancelBubble = true; dispatch(setActiveEndView(marker.key)); }} />
          </Group>
        );
      })}
    </Group>
  );
}
