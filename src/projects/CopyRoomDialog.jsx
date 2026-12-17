import { useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { withDesignApi } from '../elevation/store/cloudThunks.js';
import { copyName } from '../elevation/model/designProjects.js';
import { selectDesignPermissions } from '../store/permissions.js';
import { Button, Dialog, Input, Select } from '../ui/index.js';

export default function CopyRoomDialog({ room, phaseId, phases, onClose, onCopied }) {
  const dispatch = useDispatch();
  const teamId = useSelector((state) => state.auth.teamId);
  const { view, edit } = useSelector(selectDesignPermissions);
  const [name, setName] = useState(copyName(room.name));
  const [toPhaseId, setToPhaseId] = useState(phaseId);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  if (!teamId || !view || !edit) return null;

  const livePhases = phases.filter((phase) => !phase.archived_at);
  const canCopy = Boolean(name.trim()) && livePhases.some((phase) => phase.phase_id === toPhaseId);
  async function copy(event) {
    event.preventDefault();
    if (!canCopy || saving) return;
    setSaving(true);
    setError(null);
    const reply = await dispatch(withDesignApi((api) => api.copyRoom(room.room_id, toPhaseId, name.trim())));
    setSaving(false);
    if (reply.ok) onCopied();
    else setError(reply.message);
  }

  return <Dialog closeOnBackdrop={false} title="Copy room" onClose={onClose} size="sm">
    <div className="space-y-4">
      {error && <div role="alert" className="rounded border border-red-700 bg-red-950 p-3 text-red-200">{error}</div>}
      <form onSubmit={copy} className="space-y-4">
        <label className="block space-y-1 text-sm"><span>Name</span>
          <Input autoFocus required aria-label="Name" value={name} disabled={saving} onChange={(event) => setName(event.target.value)} className="w-full" />
        </label>
        <label className="block space-y-1 text-sm"><span>To phase</span>
          <Select aria-label="To phase" value={toPhaseId} disabled={saving} onChange={(event) => setToPhaseId(event.target.value)} className="w-full">
            {livePhases.map((phase) => <option key={phase.phase_id} value={phase.phase_id}>{phase.name}</option>)}
          </Select>
        </label>
        <div className="flex justify-end gap-2">
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={!canCopy || saving} variant="primary">Copy</Button>
        </div>
      </form>
    </div>
  </Dialog>;
}
