import { useMemo } from 'react';
import { Group, Rect } from 'react-konva';
import { CURSORS, useCursorKeys } from '../canvas/cursor.js';
import { wallRectToScreen } from '../canvas/transform.js';
import { hoodBacks } from '../model/pick.js';
import PieceRect from './PieceRect.jsx';

export default function IslandHoodBacks({ room, wall, settings, transform, selection, onSelect, cursor }) {
  const backs = useMemo(() => hoodBacks(room, wall, settings), [room, wall, settings]);
  const cursorKeys = useCursorKeys(cursor);
  return backs.map(({ run, rect, regions }) => (
    <Group key={run.id} listening={Boolean(onSelect)}>
      <Rect
        {...wallRectToScreen(rect, transform)}
        fill="rgba(0, 0, 0, 0.001)"
        onClick={(event) => {
          event.cancelBubble = true;
          onSelect(run.id);
        }}
        onMouseEnter={() => cursorKeys.request(run.id, CURSORS.select)}
        onMouseLeave={() => cursorKeys.release(run.id)}
      />
      {regions.map((region) => (
        <PieceRect key={region.id} piece={region} transform={transform} hitOnly assemblyRegion
          selected={selection.runId === run.id && selection.pieceId === region.id}
          onSelect={() => onSelect(run.id, region.id)} cursor={cursor} />
      ))}
      {selection.runId === run.id && !selection.pieceId && (
        <Rect {...wallRectToScreen(rect, transform)} fillEnabled={false}
          stroke="#38bdf8" strokeWidth={2.5} listening={false} />
      )}
    </Group>
  ));
}
