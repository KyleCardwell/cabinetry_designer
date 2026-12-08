import { Group, Line, Text } from 'react-konva';
import { ELEVATION_LINE } from '../model/constants.js';
import { plotScale } from '../model/drawingScale.js';
import { DIMENSION_TEXT_HEIGHT } from '../model/elevationDimensions.js';
import { leaderArcPoints } from '../model/leaderArc.js';
import { wallToScreen } from '../canvas/transform.js';

export default function CalloutMark({ callout, settings, transform }) {
  const calloutPoint = wallToScreen(callout, transform);
  const calloutFontSize = DIMENSION_TEXT_HEIGHT * plotScale(settings) * transform.scale;
  const calloutWidth = callout.text.length * calloutFontSize;
  const calloutLeader = leaderArcPoints(
    [callout.leader.x1, callout.leader.z1],
    [callout.leader.x2, callout.leader.z2],
  ).flatMap(([x, z]) => {
    const point = wallToScreen({ x, z }, transform);
    return [point.x, point.y];
  });
  return (
    <Group listening={false}>
      <Text
        x={calloutPoint.x - calloutWidth / 2}
        y={calloutPoint.y - calloutFontSize / 2}
        width={calloutWidth}
        height={calloutFontSize}
        align="center"
        verticalAlign="middle"
        text={callout.text}
        fontSize={calloutFontSize}
        fill={ELEVATION_LINE}
      />
      <Line points={calloutLeader} stroke={ELEVATION_LINE} strokeWidth={0.75} />
    </Group>
  );
}
