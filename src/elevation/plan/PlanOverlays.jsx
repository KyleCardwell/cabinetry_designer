import { Circle, Group, Line, Rect, Text } from 'react-konva';
import { useDispatch } from 'react-redux';
import { setActiveEndView, setActiveWall, setActiveWallSide, setView } from '../store/elevationSlice.js';
import WallDrawPreview from '../../canvas/components/WallDrawPreview.jsx';
import WallEndpoints from '../../canvas/components/WallEndpoints.jsx';
import { CURSORS } from '../canvas/cursor.js';
import { wallFrame } from '../model/geometry.js';
import { wallOutline } from '../model/wallOutline.js';
import { elevationMarkers } from './elevationMarkers.js';
import PlanElevationMarker from './PlanElevationMarker.jsx';
import PlanNearMisses from './PlanNearMisses.jsx';
import PlanCornerAngles from './PlanCornerAngles.jsx';

export default function PlanOverlays({
  room,
  settings,
  scale,
  text,
  wallMovePreview,
  selectedWall,
  signedInches,
  tool,
  entry,
  onLand,
  handleWallEndpointDrag,
  endpointFaceLabel,
  beginWallLength,
  beginCornerAngle,
  cursor,
  showsMoveHandle,
  moveHandle,
  moveHandleCursor,
  beginWallMove,
  canMoveGroup,
  beginGroupMove,
  wallDrawStart,
  liveWallDrawEnd,
  mouseWorldPos,
}) {
  const dispatch = useDispatch();
  const factor = text?.label ?? 1;
  const openMarker = ({ key, wallId, side }) => {
    if (!side) {
      dispatch(setActiveEndView(key));
      return;
    }
    dispatch(setActiveWall(wallId));
    dispatch(setActiveWallSide(side));
    dispatch(setView('elevation'));
  };
  return (
    <>
      {elevationMarkers(room, settings, scale, text?.dimension ?? 1).filter((marker) => !marker.sectionId).map((marker) => (
        <PlanElevationMarker
          key={marker.key}
          point={marker.point}
          direction={marker.direction}
          scale={scale}
          letter={marker.letter}
          line={marker.line}
          cursor={cursor}
          onOpen={tool === 'select' && !entry ? () => openMarker(marker) : undefined}
        />
      ))}
      <PlanNearMisses
        room={room}
        scale={scale}
        text={text}
        tool={tool}
        entry={entry}
        cursor={cursor}
        onLand={onLand}
      />
      <PlanCornerAngles
        room={room}
        scale={scale}
        tool={tool}
        entry={entry}
        cursor={cursor}
        onEdit={beginCornerAngle}
      />
      {wallMovePreview?.room && (
        <Group listening={false}>
          {wallMovePreview.affectedWallIds.map((wallId) => {
            const previewWall = wallMovePreview.room.walls.find(
              (wall) => wall.id === wallId,
            );
            if (!previewWall) return null;
            return (
              <Line
                key={wallId}
                points={wallOutline(wallMovePreview.room, previewWall)
                  .flatMap((point) => [point.x, point.y])}
                closed
                fill="#22d3ee"
                opacity={0.16}
                stroke="#67e8f9"
                strokeWidth={2 / scale}
                dash={[6 / scale, 4 / scale]}
              />
            );
          })}
          {(() => {
            const previewWall = wallMovePreview.room.walls.find(
              (wall) => wall.id === selectedWall?.id,
            );
            if (!previewWall) return null;
            const frame = wallFrame(wallMovePreview.room, previewWall);
            const midpoint = {
              x: (previewWall.x1 + previewWall.x2) / 2,
              y: (previewWall.y1 + previewWall.y2) / 2,
            };
            const labelOffset = previewWall.thickness + 54 * factor / scale;
            return (
              <Text
                x={midpoint.x - frame.n.x * labelOffset}
                y={midpoint.y - frame.n.y * labelOffset}
                width={100 * factor / scale}
                offsetX={50 * factor / scale}
                offsetY={6 * factor / scale}
                align="center"
                text={signedInches(wallMovePreview.delta)}
                fontSize={11 * factor / scale}
                fill="#a5f3fc"
              />
            );
          })()}
        </Group>
      )}
      {tool === 'select' && selectedWall && !entry && (
        <WallEndpoints
          wall={{ ...selectedWall, wall_id: selectedWall.id }}
          room={room}
          scale={scale}
          orthoWalls={settings.orthoWalls}
          onDrag={handleWallEndpointDrag}
          onLength={beginWallLength}
          cursor={cursor}
        />
      )}
      {showsMoveHandle && (
        <Rect
          x={moveHandle.point.x}
          y={moveHandle.point.y}
          width={10 / scale}
          height={10 / scale}
          offsetX={5 / scale}
          offsetY={5 / scale}
          fill="#22d3ee"
          stroke="#ecfeff"
          strokeWidth={1 / scale}
          cornerRadius={1.5 / scale}
          onMouseEnter={() => moveHandleCursor.request('move', CURSORS.move)}
          onMouseLeave={() => moveHandleCursor.release('move')}
          onMouseDown={(event) => {
            event.cancelBubble = true;
          }}
          onClick={(event) => {
            moveHandleCursor.release('move');
            beginWallMove(event);
          }}
          onDblClick={(event) => {
            event.cancelBubble = true;
          }}
        />
      )}
      {showsMoveHandle && canMoveGroup && (
        <Rect
          x={moveHandle.point.x + moveHandle.frame.r.x * 18 / scale}
          y={moveHandle.point.y + moveHandle.frame.r.y * 18 / scale}
          width={10 / scale}
          height={10 / scale}
          offsetX={5 / scale}
          offsetY={5 / scale}
          rotation={45}
          fill="#a78bfa"
          stroke="#ecfeff"
          strokeWidth={1 / scale}
          onMouseEnter={() => moveHandleCursor.request('group-move', CURSORS.move)}
          onMouseLeave={() => moveHandleCursor.release('group-move')}
          onMouseDown={(event) => { event.cancelBubble = true; }}
          onClick={(event) => {
            moveHandleCursor.release('group-move');
            beginGroupMove(event);
          }}
          onDblClick={(event) => { event.cancelBubble = true; }}
        />
      )}
      <WallDrawPreview
        start={tool === 'wall' ? wallDrawStart : null}
        end={entry?.kind === 'wall-draw' ? liveWallDrawEnd : mouseWorldPos}
        scale={scale}
      />
      {tool === 'wall' && mouseWorldPos?._faceLabel && (
        <Group listening={false}>
          <Circle
            x={mouseWorldPos.x}
            y={mouseWorldPos.y}
            radius={4 / scale}
            fill="#22d3ee"
            stroke="#ecfeff"
            strokeWidth={0.75 / scale}
          />
          <Text
            x={mouseWorldPos.x}
            y={mouseWorldPos.y - 10 * factor / scale}
            text={mouseWorldPos._faceLabel}
            fontSize={10 * factor / scale}
            fill="#22d3ee"
            offsetX={mouseWorldPos._faceLabel.length * 3 * factor / scale}
            offsetY={10 * factor / scale}
          />
        </Group>
      )}
      {endpointFaceLabel && (
        <Text
          listening={false}
          x={endpointFaceLabel.x}
          y={endpointFaceLabel.y - 10 * factor / scale}
          text={endpointFaceLabel.text}
          fontSize={10 * factor / scale}
          fill="#22d3ee"
          offsetX={endpointFaceLabel.text.length * 3 * factor / scale}
          offsetY={10 * factor / scale}
        />
      )}
    </>
  );
}
