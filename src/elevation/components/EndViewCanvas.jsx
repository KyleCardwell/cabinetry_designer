import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { Layer, Line, Rect, Stage } from 'react-konva';
import { elevationBaseCursor } from '../canvas/cursor.js';
import { wallLineToScreen } from '../canvas/transform.js';
import { ELEVATION_BG, ELEVATION_LINE } from '../model/constants.js';
import { endViewDrawing } from '../model/endViews.js';
import { paintEntries } from '../model/screenPaint.js';
import FacePainter from './FacePainter.jsx';
import useCanvasPan from './canvas/useCanvasPan.js';
import useCanvasView from './canvas/useCanvasView.js';

// The shared pan gesture can clear selection on a click; this canvas has no selection.
const ignoreSelection = () => {};

function EndViewCanvas({ room, endView, settings, fitRequest = 0, onZoomChange }, ref) {
  const drawing = useMemo(() => endViewDrawing(room, endView.end, settings), [room, endView, settings]);
  const entries = useMemo(() => drawing ? paintEntries(drawing) : [], [drawing]);
  const containerRef = useRef(null);
  const stageRef = useRef(null);
  const panRef = useRef(null);
  const spacePressedRef = useRef(false);
  const suppressClickRef = useRef(false);
  const clickSuppressionTimeoutRef = useRef(null);
  const dragRef = useRef(null);
  const [pointerMode, setPointerMode] = useState('idle');
  const { viewport, view, setView, resetView, transform, zoomIn, zoomOut, handleWheel } = useCanvasView({
    containerRef, stageRef, wall: drawing,
  });
  const { stopPanning, handlePanPointerDown } = useCanvasPan({
    dispatch: ignoreSelection, setView, setPointerMode, panRef, spacePressedRef,
    suppressClickRef, clickSuppressionTimeoutRef, stageRef, tool: 'select', dragRef,
  });

  useImperativeHandle(ref, () => ({ zoomIn, zoomOut }), [zoomIn, zoomOut]);
  useEffect(() => { resetView(); }, [room.id, endView.key, fitRequest, resetView]);
  useEffect(() => { onZoomChange?.(view.zoom); }, [onZoomChange, view.zoom]);
  useEffect(() => () => {
    if (clickSuppressionTimeoutRef.current !== null) globalThis.clearTimeout(clickSuppressionTimeoutRef.current);
  }, []);

  const outline = drawing ? [
    { x1: 0, z1: 0, x2: drawing.length, z2: 0 },
    ...(drawing.sides.left ? [{ x1: 0, z1: 0, x2: 0, z2: drawing.height }] : []),
    ...(drawing.sides.right ? [{ x1: drawing.length, z1: 0, x2: drawing.length, z2: drawing.height }] : []),
    ...(drawing.sides.top ? [{ x1: 0, z1: drawing.height, x2: drawing.length, z2: drawing.height }] : []),
  ] : [];

  return (
    <div ref={containerRef} className="relative h-full w-full overflow-hidden bg-gray-900"
      style={{ cursor: elevationBaseCursor('select', pointerMode) }}>
      {drawing && transform && (
        <Stage ref={stageRef} width={viewport.width} height={viewport.height}
          onPointerDown={handlePanPointerDown} onPointerCancel={stopPanning} onWheel={handleWheel}
          onContextMenu={(event) => event.evt.preventDefault()}>
          <Layer listening={false}>
            <Rect width={viewport.width} height={viewport.height} fill={ELEVATION_BG} />
            {outline.map((line, index) => (
              <Line key={index} points={wallLineToScreen(line, transform)} stroke={ELEVATION_LINE} strokeWidth={1} />
            ))}
            <FacePainter entries={entries} transform={transform} />
          </Layer>
        </Stage>
      )}
    </div>
  );
}

export default forwardRef(EndViewCanvas);
