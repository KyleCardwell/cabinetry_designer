import { useId, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import PaperSizeSelect from '../elevation/components/PaperSizeSelect.jsx';
import { PAPER_SIZES } from '../elevation/model/drawingScale.js';
import { defaultVersionLabel } from '../elevation/model/roomVersions.js';
import { issuePhaseSheets, moveRoomToPage, printPhaseSheets } from '../elevation/store/sheetThunks.js';

const alertClass = 'whitespace-pre-wrap rounded border border-red-700 bg-red-950 p-3 text-red-200';

export default function SheetPrintPanel({ phase, estProjectId, pages, loading, busy, edit, onBusyChange, onReload, onIssued }) {
  const dispatch = useDispatch();
  const userName = useSelector((state) => state.auth?.userName);
  const radioName = useId();
  const acting = useRef(false);
  const [mode, setMode] = useState('all');
  const [picked, setPicked] = useState([]);
  const [action, setAction] = useState(null);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const [issueOpen, setIssueOpen] = useState(false);
  const [label, setLabel] = useState('');
  const [note, setNote] = useState('');
  const saved = pages?.ok && pages.saved;
  // Repack is a fourth page choice: it renumbers every page, so it can't combine with the others.
  const paper = pages?.paperSize ?? 'archD';
  const savedPaper = pages?.savedPaperSize ?? 'archD';
  const sizeChanged = saved && savedPaper !== paper;
  const paperLabel = (size) => PAPER_SIZES.find(([value]) => value === size)[1];
  const repack = saved && (sizeChanged || mode === 'repack');
  const selectedMode = repack ? 'repack' : mode;
  const view = pages?.ok ? pages.view : null;
  const selected = picked.filter((page) => view?.pages.some((entry) => entry.page === page && !entry.empty));
  const noChanges = !view?.changedPages.length && !view?.newRooms.length;
  const disabled = busy || loading || !pages?.ok;
  const issueDisabled = disabled || (saved && !repack && ((mode === 'picked' && !selected.length) || (mode === 'changed' && noChanges)));
  const issuePages = !saved ? 'All pages' : repack ? 'every page, renumbered'
    : mode === 'changed' ? `changed pages (${view.changedPages.length})`
      : mode === 'picked' ? `picked pages ${[...selected].sort((a, b) => a - b).join(', ')}` : 'All pages';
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
      setError(`Couldn't ${kind === 'issue' ? 'issue' : 'print'} sheets: ${error.message}`);
    } finally {
      acting.current = false;
      setAction(null);
      onBusyChange(false);
    }
  }

  function print() {
    if (saved && !repack && ((mode === 'picked' && !selected.length) || (mode === 'changed' && noChanges))) return;
    return perform('print', async () => {
      const reply = await dispatch(printPhaseSheets({ estProjectId, phaseId: phase.phase_id, mode: repack ? 'all' : mode, picked: selected, repack }));
      if (reply.ok) setResult(reply);
      else setError(reply.message);
    });
  }

  function openIssue() {
    if (issueDisabled || acting.current || !edit || phase.archived_at) return;
    setLabel(defaultVersionLabel(userName));
    setNote('');
    setError(null);
    setIssueOpen(true);
  }

  function issue(event) {
    event.preventDefault();
    if (issueDisabled || !edit || phase.archived_at) return;
    return perform('issue', async () => {
      const reply = await dispatch(issuePhaseSheets({ estProjectId, phaseId: phase.phase_id, label, note,
        mode: repack ? 'all' : mode, picked: selected, repack }));
      if (reply.ok) {
        setIssueOpen(false);
        setResult(reply);
        await onReload();
        onIssued?.();
      } else {
        setError(reply.message);
        if (reply.reason === 'conflict') await onReload();
      }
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
      <PaperSizeSelect value={paper} disabled={disabled} onChanged={() => onReload?.()} />
      {sizeChanged && <p className="text-amber-300">Saved pages are {paperLabel(savedPaper)}; printing on {paperLabel(paper)} repacks every page.</p>}
      {!saved && <p>Pages aren't saved yet. This print packs every room from scratch; Issue sheets saves the pages.</p>}
      {displayPages.map((entry) => <div key={entry.page} className="flex flex-wrap items-center gap-3">
        {saved && selectedMode === 'picked' && !entry.empty && <input type="checkbox" aria-label={`Pick page ${entry.page}`} checked={selected.includes(entry.page)} disabled={disabled}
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
        <fieldset disabled={disabled} className="flex flex-wrap gap-4">
          <legend className="sr-only">Pages to print</legend>
          {[['all', 'All pages'], ['changed', `Changed pages (${view.changedPages.length})`], ['picked', 'Picked pages'], ['repack', 'Repack (renumber every page)']].map(([value, label]) => <label key={value} className="flex items-center gap-2">
            <input type="radio" name={radioName} value={value} checked={selectedMode === value} disabled={(sizeChanged && value !== 'repack') || (value === 'changed' && noChanges)} onChange={() => setMode(value)} />{label}
          </label>)}
        </fieldset>
      </>}
      <button type="button" className="rounded border border-gray-600 px-3 py-1 hover:bg-gray-700"
        disabled={disabled || (saved && !repack && ((mode === 'picked' && !selected.length) || (mode === 'changed' && noChanges)))} onClick={print}>
        {action === 'print' ? 'Printing…' : 'Print draft'}
      </button>
      {edit && !phase.archived_at && <button type="button" className="ml-3 rounded border border-gray-600 px-3 py-1 hover:bg-gray-700"
        disabled={issueDisabled} onClick={openIssue}>Issue sheets…</button>}
      {issueOpen && edit && !phase.archived_at && <form aria-label="Issue sheets" onSubmit={issue} className="space-y-3 rounded border border-gray-600 p-3">
        <label className="block">Label
          <input autoFocus value={label} disabled={disabled} onChange={(event) => setLabel(event.target.value)}
            className="mt-1 block w-full rounded border border-gray-600 bg-gray-900 px-3 py-2" />
        </label>
        <label className="block">Note
          <textarea value={note} disabled={disabled} placeholder="What changed (optional)" onChange={(event) => setNote(event.target.value)}
            className="mt-1 block w-full rounded border border-gray-600 bg-gray-900 px-3 py-2" />
        </label>
        <p>Prints {issuePages} and issues the changed rooms on them.</p>
        <div className="flex gap-3">
          <button type="submit" disabled={issueDisabled} className="rounded bg-blue-600 px-3 py-1 disabled:opacity-50">{action === 'issue' ? 'Issuing…' : 'Issue'}</button>
          <button type="button" disabled={disabled} className="rounded border border-gray-600 px-3 py-1" onClick={() => setIssueOpen(false)}>Cancel</button>
        </div>
      </form>}
      {action === 'move' && <p role="status">Moving room…</p>}
    </> : pages && <div role="alert" className={alertClass}>{pages.message}</div>}
    {error && <div role="alert" className={alertClass}>{error}</div>}
    {result?.ok && <div role="status">{result.lines.map((line, index) => <p key={index} className={line.warn ? 'text-amber-300' : undefined}>{line.text}</p>)}</div>}
  </div>;
}
