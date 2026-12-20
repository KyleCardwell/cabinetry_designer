import { useCallback } from 'react';
import { Group, Line, Text } from 'react-konva';
import { CURSORS, useCursorKeys } from '../canvas/cursor.js';
import { screenToWall, wallToScreen } from '../canvas/transform.js';
import { sectionNumbers, sectionX } from '../model/sections.js';
import { wallSideOf } from '../model/wallSides.js';
import useSectionDrag from './canvas/useSectionDrag.js';

/** Screen-only cuts on the face being viewed. */
export default function SectionLines({ room, wall, transform, selection, tool, entry, readOnly,
  settings, dispatch, cursor, onSelect }) {
  const cursorKeys = useCursorKeys(cursor);
  const project = useCallback((section, pointer) => screenToWall(pointer, transform).x, [transform]);
  const dragCursor = useCallback(() => CURSORS.resizeX, []);
  const { previewLine, start, click } = useSectionDrag({ room, tool, entry, readOnly,
    settings, dispatch, cursor, onSelect, project, scale: transform.scale, dragCursor });
  const numbers = sectionNumbers(room);
  return (
    <Group listening={tool === 'select' && !entry}>
      {(room.sections ?? []).filter((section) => section.wallId === wall.id
        && wallSideOf(section) === (wall.side ?? 'front')).map((stored) => {
        const section = previewLine?.id === stored.id ? previewLine : stored;
        const x = sectionX(section, wall.length);
        const top = wallToScreen({ x, z: wall.height }, transform);
        const bottom = wallToScreen({ x, z: 0 }, transform);
        const selected = selection.sectionId === section.id;
        const key = `section:${section.id}`;
        const direction = section.look === 'left' ? -1 : 1;
        return (
          <Group key={section.id}
            onPointerDown={(event) => start(stored, event, selected)}
            onMouseDown={(event) => { event.cancelBubble = true; }}
            onClick={(event) => click(section.id, event)}
            onTap={(event) => click(section.id, event)}
            onMouseEnter={() => cursorKeys.request(key, selected && !readOnly ? CURSORS.resizeX : CURSORS.select)}
            onMouseLeave={() => cursorKeys.release(key)}>
            <Line points={[top.x, top.y, bottom.x, bottom.y]} stroke="#f59e0b"
              strokeWidth={selected ? 2 : 1} dash={[12, 4, 3, 4]} hitStrokeWidth={10} />
            <Text x={top.x - 35} y={top.y - 28} width={70} align="center"
              text={`Section ${numbers.get(section.id)}`} fontSize={11}
              fontStyle={selected ? 'bold' : 'normal'} fill="#fde68a" />
            <Line points={[top.x, top.y - 8, top.x + direction * 15, top.y - 8,
              top.x + direction * 10, top.y - 12, top.x + direction * 15, top.y - 8,
              top.x + direction * 10, top.y - 4]} stroke="#f59e0b" strokeWidth={1.5} hitStrokeWidth={8} />
          </Group>
        );
      })}
    </Group>
  );
}
