import { useState } from 'react';
import { useDispatch } from 'react-redux';
import { applyStaleRoomDraft, discardStaleRoomDraft } from '../elevation/store/cloudThunks.js';
import { Button, Dialog } from '../ui/index.js';

export default function StaleDraftDialog({ staleDraft }) {
  const dispatch = useDispatch();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const savedAt = new Date(staleDraft.savedAt);

  async function choose(thunk) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const reply = await dispatch(thunk());
      if (!reply.ok) setError(reply.message);
    } finally { setBusy(false); }
  }

  return <Dialog closeOnBackdrop={false} title="Unsaved changes from this browser" busy={busy} closeOnEscape={false} onKeyDown={(event) => { if (event.key !== 'Tab') event.stopPropagation(); }}>
    <div className="space-y-4">
      <p>This browser has changes to this room from {savedAt.toLocaleDateString()} {savedAt.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })} that were never saved. The room has been saved again since.</p>
      {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
      <div className="flex flex-wrap items-start gap-3">
        <div>
          <Button autoFocus disabled={busy} variant="primary" onClick={() => choose(applyStaleRoomDraft)}>Restore my changes</Button>
          <p className="mt-1 text-xs text-gray-300">Replaces the saved room; the newer save is overwritten</p>
        </div>
        <Button disabled={busy} onClick={() => choose(discardStaleRoomDraft)}>Discard them</Button>
      </div>
    </div>
  </Dialog>;
}
