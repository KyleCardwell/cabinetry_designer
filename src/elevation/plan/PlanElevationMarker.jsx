import { Circle, Group, Line, Text } from 'react-konva';
import { MARKER_RADIUS } from './elevationMarkers.js';

/** A circled letter over a wide triangular flag pointing back at the wall. */
export default function PlanElevationMarker({ point, direction, scale, letter, line, onOpen }) {
  const radius = MARKER_RADIUS / scale;
  const flagHalfWidth = radius * 1.5;
  const perp = { x: -direction.y, y: direction.x };
  const flagBase = {
    x: point.x,
    y: point.y,
  };
  const flagTip = {
    x: point.x - direction.x * radius * 1.8,
    y: point.y - direction.y * radius * 1.8,
  };

  return (
    <Group listening={Boolean(onOpen)}
      onPointerDown={(event) => { event.cancelBubble = true; }}
      onMouseDown={(event) => { event.cancelBubble = true; }}
      onClick={(event) => { event.cancelBubble = true; onOpen?.(); }}
      onTap={(event) => { event.cancelBubble = true; onOpen?.(); }}>
      {line && <Line points={line.flatMap(({ x, y }) => [x, y])}
        stroke="#f59e0b" strokeWidth={1.5 / scale} dash={[12 / scale, 4 / scale, 3 / scale, 4 / scale]} />}
      <Line
        points={[
          flagBase.x + perp.x * flagHalfWidth, flagBase.y + perp.y * flagHalfWidth,
          flagTip.x, flagTip.y,
          flagBase.x - perp.x * flagHalfWidth, flagBase.y - perp.y * flagHalfWidth,
        ]}
        closed
        fill="#f59e0b"
      />
      <Circle x={point.x} y={point.y} radius={radius} fill="#111827" stroke="#f59e0b" strokeWidth={1.5 / scale} />
      <Text
        x={point.x - radius}
        y={point.y - radius}
        width={radius * 2}
        height={radius * 2}
        text={letter}
        align="center"
        verticalAlign="middle"
        fontSize={16 / scale}
        fill="#fde68a"
      />
    </Group>
  );
}
