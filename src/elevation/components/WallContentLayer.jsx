import { useMemo } from 'react';
import { Layer } from 'react-konva';
import { runsByDepth } from '../model/corners.js';
import { openingGeometry } from '../model/openings.js';
import { lineHeldJoints } from '../model/linePlacement.js';
import { paintEntries } from '../model/screenPaint.js';
import FacePainter from './FacePainter.jsx';
import WallItemShapes from './WallItemShapes.jsx';
import JointMarkers from './JointMarkers.jsx';
import LayoutLines from './LayoutLines.jsx';
import OpeningShape from './OpeningShape.jsx';
import RunGroup from './RunGroup.jsx';
import ShowThroughInteriors from './ShowThroughInteriors.jsx';
import SoffitShapes from './SoffitShapes.jsx';
import RecessShapes from './RecessShapes.jsx';
import WallEndPanelShapes from './WallEndPanelShapes.jsx';
import IslandHoodBacks from './IslandHoodBacks.jsx';

export default function WallContentLayer({
  wall,
  transform,
  selection,
  tool,
  pick,
  settings,
  selectOpening,
  selectLine,
  moveSelectedOpening,
  cursor,
  room,
  diagnostics,
  facePath,
  pickFace,
  doorsOff,
  showThrough,
  screenDrawing,
  interiors,
  drawerBoxes,
  adjustableShelves,
  rollouts,
  accessories,
  interiorPath,
  interiorDivider,
  pickInterior,
  setDividerEdit,
  moveDivider,
  editTrack,
  startStretch,
  updateStretch,
  finishStretch,
  startLineDrag,
  updateLineDrag,
  finishLineDrag,
  startJointDrag,
  onLockedJoint,
  previewJointDrag,
  finishJointDrag,
  unjoinRunSide,
  hoveredGlyphId,
  setHoveredGlyphId,
}) {
  const storedWall = room.walls.find((candidate) => candidate.id === wall.id);
  const heldJoints = storedWall ? lineHeldJoints(storedWall) : new Map();
  const lineLabels = Object.fromEntries((storedWall?.lines ?? []).map(({ id, label }) => [id, label]));
  const entries = useMemo(() => paintEntries(screenDrawing, { doorsOff }),
    [screenDrawing, doorsOff]);
  const showThroughByItem = useMemo(() => new Map(showThrough.map((entry) => [entry.itemId, entry])),
    [showThrough]);
  const showThroughSlot = (part) => {
    const entry = !doorsOff && part.kind === 'cabinet' && showThroughByItem.get(part.id);
    return entry ? <ShowThroughInteriors entries={[entry]} transform={transform}
      room={room} wall={wall} settings={settings} /> : null;
  };
  return (
          <Layer>
            <RecessShapes
              wall={wall}
              transform={transform}
              selectedRecessId={selection.recessId}
              onSelect={tool === 'select' ? pick : undefined}
            />
            {(wall.openings ?? []).map((opening) => (
              <OpeningShape
                key={opening.id}
                opening={opening}
                geometry={openingGeometry(opening, wall.length, settings)}
                settings={settings}
                transform={transform}
                selected={selection.openingId === opening.id}
                selectable={tool === 'select' && wall.side !== 'back'}
                onSelect={selectOpening}
                onPick={pick}
                onMove={(x) => moveSelectedOpening(opening.id, x)}
                locked={Boolean(opening.attach)}
                cursor={cursor}
              />
            ))}
            <FacePainter entries={entries} transform={transform} after={showThroughSlot} doorsOff={doorsOff} />
            <IslandHoodBacks room={room} wall={wall} settings={settings} transform={transform}
              selection={selection} onSelect={tool === 'select' ? pick : undefined} cursor={cursor} />
            <WallItemShapes
              room={room}
              wall={wall}
              settings={settings}
              transform={transform}
              selectedItemId={selection.itemId}
              onSelect={tool === 'select' ? pick : undefined}
            />
            <SoffitShapes
              wall={wall}
              transform={transform}
              selectedSoffitId={selection.soffitId}
              onSelect={tool === 'select' ? pick : undefined}
            />
            {runsByDepth(wall.runs, settings).map((run) => (
              <RunGroup
                key={run.id}
                run={run}
                room={room}
                wall={wall}
                settings={settings}
                diagnostic={diagnostics[run.id]}
                transform={transform}
                selectedRun={selection.runId === run.id}
                selectedPieceId={
                  selection.runId === run.id ? selection.pieceId : null
                }
                onSelectRun={pick}
                onSelectPiece={pick}
                selectedFacePath={selection.runId === run.id ? facePath : null}
                onSelectFace={pickFace}
                doorsOff={doorsOff}
                showThrough={showThrough.filter((entry) => entry.runId === run.id)}
                interiors={interiors.filter((entry) => entry.runId === run.id)}
                drawerBoxes={drawerBoxes.filter((entry) => entry.runId === run.id)}
                adjustableShelves={adjustableShelves}
                rollouts={rollouts}
                accessories={accessories}
                interiorPath={interiorPath}
                interiorDivider={interiorDivider}
                onSelectInterior={pickInterior}
                onEditDivider={setDividerEdit}
                onMoveDivider={moveDivider}
                onEditTrack={editTrack}
                stretchable={tool === 'select'}
                onStretchStart={startStretch}
                onStretchMove={updateStretch}
                onStretchEnd={finishStretch}
                cursor={cursor}
              />
            ))}
            <WallEndPanelShapes
              room={room}
              wall={wall}
              settings={settings}
              transform={transform}
              selectedEndpoint={selection.endPanel ?? null}
              onSelect={tool === 'select' ? pick : undefined}
              cursor={cursor}
            />
            <LayoutLines
              wall={wall}
              transform={transform}
              selectedLineId={selection.lineId ?? null}
              selectedRoomLineId={selection.roomLineId ?? null}
              onDragStart={tool === 'select' ? startLineDrag : undefined}
              onDragMove={tool === 'select' ? updateLineDrag : undefined}
              onDragEnd={tool === 'select' ? finishLineDrag : undefined}
              onSelect={tool === 'select' ? selectLine : undefined}
              cursor={cursor}
            />
            {tool === 'select' && (
              <JointMarkers
                wall={wall}
                transform={transform}
                selectedRunId={selection.runId}
                heldJoints={heldJoints}
                lineLabels={lineLabels}
                onLockedJoint={onLockedJoint}
                onJointDragStart={startJointDrag}
                onJointDragMove={previewJointDrag}
                onJointDragEnd={finishJointDrag}
                onUnjoin={unjoinRunSide}
                hoveredGlyphId={hoveredGlyphId}
                setHoveredGlyphId={setHoveredGlyphId}
                cursor={cursor}
              />
            )}
          </Layer>
  );
}
