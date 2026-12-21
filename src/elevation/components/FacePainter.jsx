import { Fragment } from 'react';
import { Group, Line, Rect, Shape } from 'react-konva';
import { screenPartStyle } from '../canvas/screenPartStyle.js';
import { wallRectToScreen, wallToScreen } from '../canvas/transform.js';
import DoorDetails from './DoorDetails.jsx';
import Hatch from './Hatch.jsx';
import LegShapes from './LegShapes.jsx';
import Pulls from './Pulls.jsx';
import SwingMarks from './SwingMarks.jsx';
import { outlineGeometry, outlinePath } from './outlinePath.js';

function partGeometry(part, transform, doorsOff) {
  const rect = wallRectToScreen(part, transform);
  const traceOutline = part.outline ? outlinePath(part.outline, transform) : null;
  const traceOuter = (context) => {
    if (traceOutline) traceOutline(context);
    else {
      context.beginPath();
      context.rect(rect.x, rect.y, rect.width, rect.height);
    }
  };
  const trace = (context) => {
    traceOuter(context);
    for (const hole of part.holes ?? []) {
      const opening = wallRectToScreen(hole, transform);
      context.rect(opening.x, opening.y, opening.width, opening.height);
    }
  };
  const geometry = part.holes?.length ? {
    fillRule: 'evenodd',
    sceneFunc(context, shape) {
      trace(context);
      if (doorsOff) {
        context.fillShape(shape);
        traceOuter(context);
        context.strokeShape(shape);
      } else context.fillStrokeShape(shape);
    },
  } : part.outline ? outlineGeometry(part.outline, transform) : rect;
  return { rect, geometry, clipFunc: (context) => { trace(context); return ['evenodd']; } };
}

/** Filled parts and their attached details in the model's back-to-front order. */
export default function FacePainter({ entries, transform, after, doorsOff = false }) {
  return (
    <Group listening={false}>
      {entries.map(({ part, clip, doorDetail, pulls, swingMarks, shapeLoops }) => {
        const { hatch, ...style } = screenPartStyle(part);
        const beyondStyle = part.beyond ? { stroke: style.stroke, strokeWidth: style.strokeWidth } : {};
        const { rect, geometry, clipFunc } = partGeometry(part, transform, doorsOff);
        const PartShape = part.outline || part.holes?.length ? Shape : Rect;
        const Slice = clip ? Group : Fragment;
        const sliceRect = clip && wallRectToScreen({
          x: part.x, width: part.width, z: clip.z1, height: clip.z2 - clip.z1,
        }, transform);
        const sliceProps = clip ? {
          clipX: sliceRect.x - style.strokeWidth,
          clipY: sliceRect.y - style.strokeWidth,
          clipWidth: sliceRect.width + 2 * style.strokeWidth,
          clipHeight: sliceRect.height + 2 * style.strokeWidth,
        } : {};
        return (
          <Slice key={clip ? `${part.id}:${clip.z1}:${clip.z2}` : part.id} {...sliceProps}>
            {part.kind === 'leg' || part.kind === 'fixture'
              || part.kind === 'accessory' && part.openEdges?.length === 4 ? (
              <LegShapes legs={[{ leg: part, outlines: shapeLoops.map(({ closed, points }) => ({
                closed, outline: points,
              })) }]} transform={transform} listening={false} />
            ) : (
              <PartShape {...geometry} {...style} fillEnabled={style.fill !== null} />
            )}
            {doorsOff && (part.holes ?? []).map((hole, index) => (
              <Rect key={`hole:${index}`} {...wallRectToScreen(hole, transform)}
                stroke={style.stroke} strokeWidth={style.strokeWidth} dash={[4, 3]} fillEnabled={false} />
            ))}
            {hatch && (
              <Group clipFunc={clipFunc}>
                <Hatch rect={rect} />
              </Group>
            )}
            {(part.lines ?? []).map((line, index) => {
              const from = wallToScreen({ x: line.x1, z: line.z1 }, transform);
              const to = wallToScreen({ x: line.x2, z: line.z2 }, transform);
              return <Line key={`line:${index}`} points={[from.x, from.y, to.x, to.y]}
                stroke={style.stroke} strokeWidth={part.beyond ? style.strokeWidth : 0.5} />;
            })}
            {after?.(part)}
            {doorDetail && (
              <DoorDetails parts={[{
                ...part, key: part.id, openings: doorDetail.openings ?? [],
                lines: doorDetail.profileLines ?? [], miters: doorDetail.miters ?? [],
                label: doorDetail.tag,
              }]} warnings={[]} transform={transform} showDetails showTags={Boolean(doorDetail.tag)} />
            )}
            <SwingMarks marks={swingMarks} transform={transform} {...beyondStyle} />
            <Pulls pulls={pulls} transform={transform} {...beyondStyle} />
          </Slice>
        );
      })}
    </Group>
  );
}
