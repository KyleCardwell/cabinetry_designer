import { useEffect, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { selectSettings } from '../store/selectors.js';
import { drawingErrorMessage, requestRoomDrawings, saveBlob } from '../../api/drawings.js';
import { toDrawingPayload, drawingZipName, drawingSheet } from '../model/drawingPayload.js';
import { paperSize } from '../model/drawingScale.js';
import { drawingRevision } from '../model/roomVersions.js';
import { setMessage } from '../store/elevationSlice.js';
import { loadRoomVersions } from '../store/cloudThunks.js';

export default function ExportDxfButton() {
  const dispatch = useDispatch();
  const { rooms, activeRoomId, source, cloud } = useSelector((state) => state.elevation);
  const settings = useSelector(selectSettings);
  const room = rooms.find((candidate) => candidate.id === activeRoomId) ?? null;
  const [busy, setBusy] = useState(false);
  const messageTimeout = useRef(null);

  useEffect(() => () => clearTimeout(messageTimeout.current), []);

  const showMessage = (text) => {
    clearTimeout(messageTimeout.current);
    dispatch(setMessage(text));
    messageTimeout.current = setTimeout(() => dispatch(setMessage(null)), 4000);
  };

  const exportDxf = async () => {
    if (busy || !room) return;
    setBusy(true);
    try {
      let versions = [];
      if (paperSize(settings) === 'archD' && (source === 'cloud' || source === 'version')) {
        try {
          const reply = await dispatch(loadRoomVersions(cloud?.room?.id));
          if (reply.ok) versions = reply.versions;
        } catch {
          // Revision history is optional; a failed load must not prevent export.
        }
      }
      const payload = toDrawingPayload(room, settings, {
        revision: drawingRevision(source, cloud?.room),
        sheet: drawingSheet(settings, {
          project: cloud?.project, date: new Date(), versions, source, issuedSeq: cloud?.room?.issued?.seq,
        }),
      });
      if (payload.elevations.length === 0) {
        showMessage('Nothing to export: no wall has cabinets');
        return;
      }
      const blob = await requestRoomDrawings(payload);
      saveBlob(blob, drawingZipName(room.name));
      showMessage(`Exported ${payload.elevations.length} elevations`);
    } catch (error) {
      showMessage(`DXF export failed: ${await drawingErrorMessage(error)}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <button
      type="button"
      disabled={busy || !room}
      onClick={exportDxf}
      className="rounded bg-gray-700 px-3 py-1.5 text-sm text-gray-300 transition-colors hover:bg-gray-600 disabled:cursor-not-allowed disabled:opacity-40"
    >
      {busy ? 'Exporting…' : 'Export DXF'}
    </button>
  );
}
