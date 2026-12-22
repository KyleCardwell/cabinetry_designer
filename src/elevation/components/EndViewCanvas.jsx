import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { Layer, Line, Rect, Shape, Stage } from 'react-konva';
import { elevationBaseCursor } from '../canvas/cursor.js';
import { dimensionRowOffsets, layoutDimensionRow } from '../canvas/dimensionLayout.js';
import { partBadgeWidth, PART_BADGE_HEIGHT } from '../canvas/partNumberLayout.js';
import { wallLineToScreen, wallRectToScreen } from '../canvas/transform.js';
import { assemblySideChains, assemblySideDrawing } from '../model/assemblySideView.js';
import { ELEVATION_BG, ELEVATION_LINE } from '../model/constants.js';
import { endViewChains } from '../model/endViewDimensions.js';
import { endViewPartNumbers } from '../model/endViewPartNumbers.js';
import { endViewDrawing } from '../model/endViews.js';
import { partNumbers } from '../model/partNumbers.js';
import { paintEntries } from '../model/screenPaint.js';
import { runScene } from '../model/runScene.js';
import { sectionChains } from '../model/sectionDimensions.js';
import { sectionDrawing } from '../model/sectionDrawing.js';
import DimensionRow from './DimensionRow.jsx';
import FacePainter from './FacePainter.jsx';
import PartNumberBadges from './PartNumberBadges.jsx';
import { outlineGeometry } from './outlinePath.js';
import useCanvasPan from './canvas/useCanvasPan.js';
import useCanvasView from './canvas/useCanvasView.js';

// The shared pan gesture can clear selection on a click; this canvas has no selection.
const ignoreSelection = () => {};

function EndViewCanvas({ room, endView, settings, selectedRegionId, fitRequest = 0, onZoomChange }, ref) {
  const drawing = useMemo(() => endView.assembly
    ? assemblySideDrawing(room, endView.assembly.wall, endView.assembly.run, settings)
    : endView.section ? sectionDrawing(room, endView.section, settings)
    : endViewDrawing(room, endView.end, settings), [room, endView, settings]);
  const entries = useMemo(() => drawing ? paintEntries(drawing, { accessoryShapes: true }) : [], [drawing]);
  const chains = useMemo(() => drawing ? (endView.assembly
    ? assemblySideChains(endView.assembly.run,
      runScene(room, endView.assembly.wall, endView.assembly.run, settings).regions, drawing)
    : endView.section
    ? sectionChains(room, endView.section, drawing, settings)
    : endViewChains(room, endView.end, drawing, settings)) : null,
    [room, endView, drawing, settings]);
  const fitBounds = useMemo(() => {
    if (!drawing) return null;
    if (drawing.bounds) return drawing.bounds;
    const bounds = { left: 0, right: drawing.length, bottom: 0, top: drawing.sides.top ? drawing.height : 0 };
    for (const { x, z, width, height } of drawing.parts) {
      bounds.left = Math.min(bounds.left, x);
      bounds.right = Math.max(bounds.right, x + width);
      bounds.bottom = Math.min(bounds.bottom, z);
      bounds.top = Math.max(bounds.top, z + height);
    }
    return bounds;
  }, [drawing]);
  const dimensionGroups = useMemo(() => {
    if (!chains) return [];
    return [
      { side: 'below', orientation: 'horizontal', chains: chains.below, clearance: -fitBounds.bottom },
      { side: 'above', orientation: 'horizontal', chains: chains.above, clearance: fitBounds.top - drawing.height },
      ...[chains.heights, chains.otherHeights].filter(Boolean).map(({ side, columns }) => ({
        side,
        orientation: 'vertical',
        chains: ['inner', 'middle', 'outer'].map((column) => columns[column]),
        clearance: side === 'left' ? -fitBounds.left : fitBounds.right - drawing.length,
      })),
    ].map((group) => ({ ...group, chains: group.chains.filter((chain) => chain.length > 0) }));
  }, [chains, drawing, fitBounds]);
  const fitPadding = useMemo(() => {
    const padding = { top: 40, right: 40, bottom: 40, left: 40 };
    for (const { side, orientation, chains } of dimensionGroups) {
      if (!chains.length) continue;
      // Budget both pop-out levels at fit, including those on the outermost row.
      const { inner, outer } = dimensionRowOffsets(orientation, 2);
      const edge = side === 'below' ? 'bottom' : side === 'above' ? 'top' : side;
      padding[edge] += inner + (chains.length - 1) * (outer - inner) + 24;
    }
    return padding;
  }, [dimensionGroups]);
  const containerRef = useRef(null);
  const stageRef = useRef(null);
  const panRef = useRef(null);
  const spacePressedRef = useRef(false);
  const suppressClickRef = useRef(false);
  const clickSuppressionTimeoutRef = useRef(null);
  const dragRef = useRef(null);
  const [pointerMode, setPointerMode] = useState('idle');
  const { viewport, view, setView, resetView, transform, zoomIn, zoomOut, handleWheel } = useCanvasView({
    containerRef, stageRef, wall: drawing, fitBounds, fitPadding,
  });
  const numbering = useMemo(() => settings.showPartNumbers ? partNumbers(room, settings) : null,
    [room, settings]);
  const badges = useMemo(() => {
    if (!drawing || !transform || !numbering) return [];
    return endViewPartNumbers(drawing, numbering.byKey, {
      sizeOf: (text) => ({
        width: partBadgeWidth(text) / transform.scale,
        height: PART_BADGE_HEIGHT / transform.scale,
      }),
      gap: 3 / transform.scale,
    });
  }, [drawing, transform, numbering]);
  const dimensionRows = useMemo(() => {
    if (!transform) return [];
    const factor = transform.text.dimension;
    return dimensionGroups.flatMap(({ side, orientation, chains, clearance }) => {
      const edgeGapPx = clearance * transform.scale;
      let offsetPx = edgeGapPx + dimensionRowOffsets(orientation, 0, false, factor).inner;
      return chains.map((segments, index) => {
        const row = { key: `${side}:${index}`, segments, side, orientation, edgeGapPx, offsetPx };
        const { levels } = layoutDimensionRow(segments, { scale: transform.scale, fontSize: 11 * factor });
        const { inner, outer } = dimensionRowOffsets(orientation, levels, false, factor);
        offsetPx += outer - inner;
        return row;
      });
    });
  }, [dimensionGroups, transform]);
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
    ...(!drawing.bounds ? [{ x1: 0, z1: 0, x2: drawing.length, z2: 0 }] : []),
    ...(drawing.sides.left ? [{ x1: 0, z1: drawing.bounds?.bottom ?? 0, x2: 0, z2: drawing.height }] : []),
    ...(drawing.sides.right ? [{ x1: drawing.length, z1: 0, x2: drawing.length, z2: drawing.height }] : []),
    ...(drawing.sides.top ? [{ x1: 0, z1: drawing.height, x2: drawing.length, z2: drawing.height }] : []),
  ] : [];
  const selectedPart = endView.assembly && selectedRegionId ? drawing?.parts.find(({ id, kind }) => (
    kind === 'profile' && id.endsWith(`:${selectedRegionId}`)
  )) : null;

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
            {dimensionRows.map(({ key, ...row }) => (
              <DimensionRow key={key} {...row} transform={transform} wallLength={drawing.length} />
            ))}
            {numbering && (
              <PartNumberBadges badges={badges} overrideKeys={numbering.overrideKeys} transform={transform} />
            )}
            {selectedPart && (selectedPart.outline ? (
              <Shape {...outlineGeometry(selectedPart.outline, transform)}
                fillEnabled={false} stroke="#38bdf8" strokeWidth={2.5} />
            ) : (
              <Rect {...wallRectToScreen(selectedPart, transform)}
                fillEnabled={false} stroke="#38bdf8" strokeWidth={2.5} />
            ))}
          </Layer>
        </Stage>
      )}
    </div>
  );
}

export default forwardRef(EndViewCanvas);
