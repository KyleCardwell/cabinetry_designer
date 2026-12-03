import { useId, useRef, useState } from 'react';
import { useDispatch } from 'react-redux';
import { moveRoomToPage, printPhaseSheets } from '../elevation/store/sheetThunks.js';

const alertClass = 'whitespace-pre-wrap rounded border border-red-700 bg-red-950 p-3 text-red-200';

export default function SheetPrintPanel({ phase, estProjectId, pages, loading, busy, edit, onBusyChange, onReload }) {
  const dispatch = useDispatch();
  const radioName = useId();
  const acting = useRef(false);
  const [mode, setMode] = useState('all');
  const [picked, setPicked] = useState([]);
  const [repack, setRepack] = useState(false);
  const [action, setAction] = useState(null);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const saved = pages?.ok && pages.saved;
  const view = pages?.ok ? pages.view : null;
  const selected = picked.filter((page) => view?.pages.some((entry) => entry.page === page && !entry.empty));
  const noChanges = !view?.changedPages.length && !view?.newRooms.length;
  const disabled = busy || loading || !pages?.ok;
  const names = new Map(phase.rooms.map((room) => [room.room_id, room.name]));
  const returnedPages = !saved && result?.ok && !result.repack ? result.assignment?.pages : null;
  const displayPages = saved ? view.pages : (returnedPages ?? []).map(({ page, roomIds }) => ({
    page, rooms: roomIds.map((id) => ({ id, name: names.get(id) })),
  }));

  async function perform(kind, work) {
    if (disabled || acting.current) return;
    acting.current = true;
    onBusyChange(true);
    setAction(kind);
    setError(null);
    try { await work(); } catch (error) {
      setError(`Couldn't print sheets: ${error.message}`);
    } finally {
      acting.current = false;
      setAction(null);
      onBusyChange(false);
    }
  }

  function print() {
    if (saved && !repack && ((mode === 'picked' && !selected.length) || (mode === 'changed' && noChanges))) return;
    return perform('print', async () => {
      const reply = await dispatch(printPhaseSheets({ estProjectId, phaseId: phase.phase_id, mode, picked: selected, repack: saved && repack }));
      if (reply.ok) setResult(reply);
      else setError(reply.message);
    });
  }

  function move(roomId, value) {
    if (!value || !edit || phase.archived_at) return;
    return perform('move', async () => {
      const reply = await dispatch(moveRoomToPage({ estProjectId, phaseId: phase.phase_id, roomId,
        target: value === 'new' ? 'new' : Number(value), fromAssignment: saved ? null : result.assignment }));
      if (reply.ok || reply.reason === 'conflict') await onReload();
      if (!reply.ok) setError(reply.message);
    });
  }

  function roomLabel(room, page) {
    return <span key={room.id} className="inline-flex items-center gap-2">
      <span>{room.name}</span>
      {edit && !phase.archived_at && <select aria-label={`Move ${room.name} to page`} value="" disabled={disabled}
        className="rounded border border-gray-600 bg-gray-900 px-2 py-1" onChange={(event) => move(room.id, event.target.value)}>
        <option value="" disabled>Move to…</option>
        {displayPages.filter((entry) => entry.page !== page).map((entry) => <option key={entry.page} value={entry.page}>Page {entry.page}</option>)}
        <option value="new">New page</option>
      </select>}
    </span>;
  }

  return <div aria-label="Sheet print options" aria-busy={Boolean(busy || loading)} className="space-y-3 rounded border border-gray-600 p-3 text-sm">
    {loading ? <p role="status">Loading pages…</p> : pages?.ok ? <>
      {!saved && <p>Pages aren't saved yet. This print packs every room from scratch; Issue sheets saves the pages.</p>}
      {displayPages.map((entry) => <div key={entry.page} className="flex flex-wrap items-center gap-3">
        {saved && !entry.empty && <input type="checkbox" aria-label={`Pick page ${entry.page}`} checked={selected.includes(entry.page)} disabled={disabled || repack}
          onChange={(event) => setPicked((value) => event.target.checked ? [...value, entry.page] : value.filter((page) => page !== entry.page))} />}
        <span className="font-semibold">Page {entry.page}</span>
        {entry.rooms.map((room) => roomLabel(room, entry.page))}
        {saved && <span className={entry.changed && entry.sent ? 'text-amber-300' : undefined}>
          {entry.empty ? 'Empty' : !entry.sent ? 'Not sent yet' : entry.changed ? 'Changed' : ''}
        </span>}
      </div>)}
      {saved && view.newRooms.length > 0 && <div>
        <p>Not on a page yet: {view.newRooms.map(({ name }) => name).join(', ')} (they go on the last page or a new one)</p>
        {edit && !phase.archived_at && <div className="flex flex-wrap gap-3">{view.newRooms.map((room) => roomLabel(room, null))}</div>}
      </div>}
      {pages.notes?.map((id) => <p key={id} className="text-amber-300">{names.get(id)}: its last issue couldn't be read, so it prints from the current drawing.</p>)}
      {saved && <>
        <fieldset disabled={disabled || repack} className="flex flex-wrap gap-4">
          <legend className="sr-only">Pages to print</legend>
          {[['all', 'All pages'], ['changed', `Changed pages (${view.changedPages.length})`], ['picked', 'Picked pages']].map(([value, label]) => <label key={value} className="flex items-center gap-2">
            <input type="radio" name={radioName} value={value} checked={mode === value} disabled={value === 'changed' && noChanges} onChange={() => setMode(value)} />{label}
          </label>)}
        </fieldset>
        <label className="flex items-center gap-2"><input type="checkbox" checked={repack} disabled={disabled} onChange={(event) => setRepack(event.target.checked)} />Repack (renumber every page)</label>
      </>}
      <button type="button" className="rounded border border-gray-600 px-3 py-1 hover:bg-gray-700"
        disabled={disabled || (saved && !repack && ((mode === 'picked' && !selected.length) || (mode === 'changed' && noChanges)))} onClick={print}>
        {action === 'print' ? 'Printing…' : 'Print'}
      </button>
      {action === 'move' && <p role="status">Moving room…</p>}
    </> : pages && <div role="alert" className={alertClass}>{pages.message}</div>}
    {error && <div role="alert" className={alertClass}>{error}</div>}
    {result?.ok && <div role="status">{result.lines.map((line, index) => <p key={index} className={line.warn ? 'text-amber-300' : undefined}>{line.text}</p>)}</div>}
  </div>;
}
