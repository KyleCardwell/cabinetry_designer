import { useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { DndContext, closestCenter, KeyboardSensor, PointerSensor, useSensor, useSensors } from '@dnd-kit/core';
import { restrictToParentElement, restrictToVerticalAxis } from '@dnd-kit/modifiers';
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { withDesignApi } from '../elevation/store/cloudThunks.js';
import { selectDesignPermissions } from '../store/permissions.js';
import { reorderedRoomIds } from './roomText.js';

function SortableRoom({ room, saving, autoFocus }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition } = useSortable({ id: room.room_id, disabled: saving });
  return <div ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} className="flex items-center gap-3 rounded border border-gray-700 bg-gray-900 p-2">
    <button type="button" ref={setActivatorNodeRef} {...attributes} {...listeners} aria-label={`Drag ${room.name}`} autoFocus={autoFocus} disabled={saving} className="cursor-grab touch-none rounded px-2 py-1 text-xl active:cursor-grabbing disabled:opacity-50">⠿</button>
    <span className="min-w-0 break-words">{room.name}</span>
  </div>;
}

export default function ReorderRoomsDialog({ phase, onClose, onSaved }) {
  const dispatch = useDispatch();
  const teamId = useSelector((state) => state.auth.teamId);
  const { view, edit } = useSelector(selectDesignPermissions);
  const rooms = phase.rooms;
  const liveRooms = [...rooms].sort((a, b) => a.sort - b.sort).filter((room) => !room.archived_at);
  const [ids, setIds] = useState(() => liveRooms.map((room) => room.room_id));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  if (!teamId || !view || !edit) return null;

  const changed = ids.some((id, index) => id !== liveRooms[index]?.room_id);
  function dragEnd({ active, over }) {
    if (saving || !over || active.id === over.id) return;
    setIds((current) => arrayMove(current, current.indexOf(active.id), current.indexOf(over.id)));
  }

  async function save() {
    const order = reorderedRoomIds(rooms, ids);
    if (!changed || saving || !order) return;
    setSaving(true);
    setError(null);
    const reply = await dispatch(withDesignApi((api) => api.reorderRooms(phase.phase_id, order)));
    setSaving(false);
    if (reply.ok) onSaved();
    else setError(reply.message);
  }

  return <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onKeyDown={(event) => {
    if (event.key === 'Escape') { event.stopPropagation(); if (!saving) onClose(); }
  }}>
    <section role="dialog" aria-modal="true" aria-labelledby="reorder-rooms-title" className="w-full max-w-md max-h-[calc(100vh-2rem)] flex flex-col rounded border border-gray-700 bg-gray-800 p-6 space-y-4">
      <h2 id="reorder-rooms-title" className="text-lg font-semibold shrink-0">Reorder rooms — {phase.name}</h2>
      {error && <div role="alert" className="shrink-0 rounded border border-red-700 bg-red-950 p-3 text-red-200">{error}</div>}
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={dragEnd} modifiers={[restrictToVerticalAxis, restrictToParentElement]}>
        <SortableContext items={ids} strategy={verticalListSortingStrategy}>
          <div className="min-h-0 overflow-y-auto space-y-2">
            {ids.map((id, index) => <SortableRoom key={id} room={liveRooms.find((room) => room.room_id === id)} saving={saving} autoFocus={index === 0} />)}
          </div>
        </SortableContext>
      </DndContext>
      <div className="flex shrink-0 justify-end gap-2">
        <button type="button" disabled={saving} className="rounded border border-gray-600 px-4 py-2 hover:bg-gray-700 disabled:opacity-50" onClick={onClose}>Cancel</button>
        <button type="button" disabled={!changed || saving} className="rounded bg-blue-600 px-4 py-2 hover:bg-blue-500 disabled:opacity-50" onClick={save}>Save order</button>
      </div>
    </section>
  </div>;
}
