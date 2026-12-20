import { useCallback, useEffect, useRef, useState } from 'react';
import { wallLength } from '../../model/geometry.js';
import { sectionSnapX } from '../../model/sections.js';
import { wallSideOf } from '../../model/wallSides.js';
import { updateSection } from '../../store/elevationSlice.js';

// Like room lines, the first press selects; a selected section drags after three pixels.
export const DRAG_THRESHOLD_PX = 3;

export default function useSectionDrag({ room, tool, entry, settings, dispatch, project, scale, cursor, onSelect, readOnly, dragCursor }) {
  const gesture = useRef(null);
  const handledPress = useRef(false);
  const [previewLine, setPreviewLine] = useState(null);

  const cancel = useCallback(() => {
    if (!gesture.current) return;
    const { active } = gesture.current;
    gesture.current = null;
    setPreviewLine(null);
    if (active) cursor?.releaseHold();
  }, [cursor]);

  useEffect(() => {
    const move = (event) => {
      const current = gesture.current;
      if (!current || current.pointerId !== event.pointerId) return null;
      current.stage.setPointersPositions(event);
      const pointer = current.stage.getPointerPosition();
      if (!pointer) { cancel(); return null; }
      if (!current.active) {
        const moved = Math.hypot(pointer.x - current.startPointer.x, pointer.y - current.startPointer.y);
        if (moved < DRAG_THRESHOLD_PX) return null;
        current.active = true;
        cursor?.hold(dragCursor(current.line));
      }
      const wall = room.walls.find(({ id }) => id === current.line.wallId);
      const x = sectionSnapX(room, wall, wallSideOf(current.line),
        project(current.line, pointer) - current.grabOffset, settings, { tolerance: 8 / scale });
      const line = { ...current.line, value: current.line.from === 'left' ? x : wallLength(wall) - x };
      setPreviewLine(line);
      return line;
    };
    const finish = (event) => {
      if (!gesture.current || gesture.current.pointerId !== event.pointerId) return;
      const line = move(event);
      cancel();
      if (!line) return;
      dispatch(updateSection({ sectionId: line.id, value: line.value }));
    };
    const losePointer = (event) => {
      if (event.pointerId === gesture.current?.pointerId) cancel();
    };
    const leaveWindow = (event) => { if (!event.relatedTarget) losePointer(event); };
    const escape = (event) => {
      if (event.key !== 'Escape' || !gesture.current) return;
      event.preventDefault();
      // Run before usePlanKeys so cancelling does not also clear the selection.
      event.stopImmediatePropagation();
      cancel();
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', finish);
    window.addEventListener('pointercancel', losePointer);
    window.addEventListener('lostpointercapture', losePointer);
    window.addEventListener('pointerout', leaveWindow);
    window.addEventListener('blur', cancel);
    window.addEventListener('keydown', escape, true);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', finish);
      window.removeEventListener('pointercancel', losePointer);
      window.removeEventListener('lostpointercapture', losePointer);
      window.removeEventListener('pointerout', leaveWindow);
      window.removeEventListener('blur', cancel);
      window.removeEventListener('keydown', escape, true);
      cancel();
    };
  }, [cancel, cursor, dispatch, dragCursor, project, room, scale, settings]);

  useEffect(() => { cancel(); }, [room, tool, entry, readOnly, cancel]);

  const start = (line, event, selected) => {
    event.cancelBubble = true;
    if (tool !== 'select' || entry || event.evt.button !== 0 || gesture.current) return;
    handledPress.current = true;
    if (!selected) {
      onSelect?.(line.id);
      return;
    }
    if (readOnly) return;
    const stage = event.target.getStage();
    const startPointer = stage?.getPointerPosition();
    if (!stage || !startPointer) return;
    event.evt.preventDefault();
    const wall = room.walls.find(({ id }) => id === line.wallId);
    if (!wall) return;
    const x = line.from === 'left' ? line.value : wallLength(wall) - line.value;
    gesture.current = { line, stage, pointerId: event.evt.pointerId, startPointer, active: false,
      grabOffset: project(line, startPointer) - x };
  };

  const click = (lineId, event) => {
    event.cancelBubble = true;
    if (tool === 'select' && !entry && !handledPress.current) onSelect?.(lineId);
    handledPress.current = false;
  };

  return { previewLine, start, click };
}
