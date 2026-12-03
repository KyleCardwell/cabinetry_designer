import { Fragment, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useDispatch } from 'react-redux';
import { newRoomDocument, nextName, ROOM_STATUS_LABELS } from '../elevation/model/designProjects.js';
import { loadSheetPages } from '../elevation/store/sheetThunks.js';
import SheetPrintPanel from './SheetPrintPanel.jsx';
import ProjectSettingsPanel from './ProjectSettingsPanel.jsx';
import { movedRoomOrder, openRoomChips } from './roomText.js';
import VersionList from './VersionList.jsx';

export const ROOM_STATUS_COLORS = { drafting: 'bg-gray-700 text-gray-200', approved: 'bg-teal-950 text-teal-300', released: 'bg-blue-950 text-blue-300' };

export function InlineName({ name, label, editable, busy, onRename, children }) {
  const [draft, setDraft] = useState(null);
  const finished = useRef(false);
  function commit() {
    if (finished.current) return;
    finished.current = true;
    setDraft(null);
    const value = draft.trim();
    if (value && value !== name) onRename(value);
  }
  return <div className="flex items-center gap-3">
    {draft === null ? <>
      {children}
      {editable && <button type="button" disabled={busy} className="text-sm text-gray-400 hover:underline" onClick={() => { finished.current = false; setDraft(name); }}>Rename</button>}
    </> : <input autoFocus aria-label={label} value={draft} className="rounded border border-gray-600 bg-gray-900 px-2 py-1 text-gray-100" onChange={(event) => setDraft(event.target.value)} onBlur={commit} onKeyDown={(event) => {
      if (event.key === 'Enter') { event.preventDefault(); commit(); }
      if (event.key === 'Escape') { event.preventDefault(); finished.current = true; setDraft(null); }
    }} />}
  </div>;
}

export default function PhaseSection({ phase, projectId, estProjectId, printReady, edit, busy, includeArchived, openRooms = {}, onWrite, onCopy, onIssued, settingsOpen, settingsReady, settingsBusy, onSettings }) {
  const dispatch = useDispatch();
  const [versionRooms, setVersionRooms] = useState({});
  const [sheetsOpen, setSheetsOpen] = useState(false);
  const [sheetPages, setSheetPages] = useState(null);
  const [sheetsLoading, setSheetsLoading] = useState(false);
  const [sheetsBusy, setSheetsBusy] = useState(false);
  const archived = Boolean(phase.archived_at);
  const rooms = [...phase.rooms].sort((a, b) => a.sort - b.sort);
  const visibleRooms = rooms.filter((room) => includeArchived || !room.archived_at);

  async function reloadSheetPages() {
    setSheetsLoading(true);
    try {
      setSheetPages(await dispatch(loadSheetPages({ estProjectId, phaseId: phase.phase_id })));
    } catch (error) {
      setSheetPages({ ok: false, message: `Couldn't print sheets: ${error.message}` });
    } finally {
      setSheetsLoading(false);
    }
  }

  async function toggleSheets() {
    if (!printReady || sheetsBusy || archived) return;
    setSheetsOpen(!sheetsOpen);
    if (!sheetsOpen) {
      setSheetsBusy(true);
      try { await reloadSheetPages(); } finally { setSheetsBusy(false); }
    }
  }

  return <section aria-label={phase.name} className={`rounded border border-gray-700 p-4 space-y-4 ${archived ? 'text-gray-500' : ''}`}>
    <div className="flex items-center justify-between gap-4">
      <InlineName name={phase.name} label="Phase name" editable={edit && !archived} busy={busy} onRename={(name) => onWrite((api) => api.updatePhase(phase.phase_id, { name }))}>
        <h2 className="font-semibold">{phase.name}</h2>
      </InlineName>
      <button type="button" disabled={settingsBusy} aria-expanded={Boolean(settingsOpen)} onClick={onSettings}>Settings</button>
      {!archived && <button type="button" disabled={!printReady || sheetsBusy} aria-expanded={sheetsOpen} onClick={toggleSheets}>Print sheets</button>}
      {edit && <button type="button" disabled={busy} onClick={() => onWrite((api) => api.updatePhase(phase.phase_id, { archived: !archived }))}>{archived ? 'Restore' : 'Archive'}</button>}
    </div>
    {sheetsOpen && !archived && <SheetPrintPanel phase={phase} estProjectId={estProjectId} pages={sheetPages}
      loading={sheetsLoading} busy={sheetsBusy || busy || !printReady} edit={edit}
      onBusyChange={setSheetsBusy} onReload={reloadSheetPages} onIssued={onIssued} />}
    {settingsOpen && (settingsReady ? <ProjectSettingsPanel key={phase.phase_id} level="phase" /> : <p role="status">Loading phase settings…</p>)}
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className="text-gray-400"><tr>{['Name', 'Status', 'Last issued', 'Updated', ''].map((heading) => <th key={heading} scope="col" className="px-2 py-2">{heading}</th>)}</tr></thead>
        <tbody>{visibleRooms.map((room) => {
          const roomArchived = Boolean(room.archived_at);
          const greyed = archived || roomArchived;
          const upOrder = edit && !greyed ? movedRoomOrder(rooms, room.room_id, -1, visibleRooms) : null;
          const downOrder = edit && !greyed ? movedRoomOrder(rooms, room.room_id, 1, visibleRooms) : null;
          return <Fragment key={room.room_id}><tr className={`border-t border-gray-700 ${greyed ? 'text-gray-500' : ''}`}>
            <td className="px-2 py-3"><InlineName name={room.name} label="Room name" editable={edit && !greyed} busy={busy} onRename={(name) => onWrite((api) => api.updateRoomInfo(room.room_id, { name }))}>
              <Link to={`/projects/${projectId}/rooms/${room.room_id}`} className="hover:underline">{room.name}</Link>
              {openRoomChips(openRooms[room.room_id] ?? []).map((chip) => <span key={chip.label} className={`rounded px-2 py-1 text-xs ${chip.editing ? 'bg-amber-950 text-amber-300' : 'bg-gray-700 text-gray-300'}`}>{chip.label}</span>)}
            </InlineName></td>
            <td className="px-2 py-3"><span className={`rounded px-2 py-1 text-xs ${greyed ? 'bg-gray-800 text-gray-500' : ROOM_STATUS_COLORS[room.status]}`}>{ROOM_STATUS_LABELS[room.status]}</span></td>
            <td className="px-2 py-3">{room.last_version ? <button type="button" aria-expanded={Boolean(versionRooms[room.room_id])}
              className="text-blue-400 hover:underline" onClick={() => setVersionRooms((value) => ({ ...value, [room.room_id]: !value[room.room_id] }))}>
              {`${room.last_version.label} (v${room.last_version.seq})`}
            </button> : '—'}</td>
            <td className="px-2 py-3">{room.updated_at ? new Date(room.updated_at).toLocaleDateString() : '—'}{room.updated_by_name && ` · ${room.updated_by_name}`}</td>
            <td className="px-2 py-3"><div className="flex justify-end gap-3">
              {edit && !greyed && <>
                <button type="button" aria-label={`Move ${room.name} up`} disabled={busy || !upOrder} onClick={() => onWrite((api) => api.reorderRooms(phase.phase_id, upOrder))}>↑</button>
                <button type="button" aria-label={`Move ${room.name} down`} disabled={busy || !downOrder} onClick={() => onWrite((api) => api.reorderRooms(phase.phase_id, downOrder))}>↓</button>
              </>}
              {edit && !greyed && <button type="button" disabled={busy} onClick={() => onCopy(room)}>Copy</button>}
              {edit && (!archived || roomArchived) && <button type="button" disabled={busy} onClick={() => onWrite((api) => api.updateRoomInfo(room.room_id, { archived: !roomArchived }))}>{roomArchived ? 'Restore' : 'Archive'}</button>}
            </div></td>
          </tr>
          {room.last_version && versionRooms[room.room_id] && <tr className="border-t border-gray-700">
            <td colSpan={5} className="px-2 py-3"><VersionList projectId={projectId} roomId={room.room_id} /></td>
          </tr>}
          </Fragment>;
        })}</tbody>
      </table>
    </div>
    {edit && !archived && <button type="button" disabled={busy} className="rounded border border-gray-600 px-3 py-1 hover:bg-gray-700" onClick={() => {
      const name = nextName('Room', rooms.map((room) => room.name));
      const { document, schemaVersion } = newRoomDocument(name);
      return onWrite((api) => api.createRoom(phase.phase_id, name, document, schemaVersion));
    }}>+ Room</button>}
  </section>;
}
