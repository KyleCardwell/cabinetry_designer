import { useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { withDesignApi } from '../elevation/store/cloudThunks.js';
import { selectDesignPermissions } from '../store/permissions.js';
import { Button, Dialog, Input } from '../ui/index.js';

const FIELDS = [['est_project_name', 'Project name'], ['est_client_name', 'Client'], ['street', 'Street'], ['city', 'City'], ['state', 'State'], ['zip', 'Zip']];

export default function ProjectInfoDialog({ project, onClose, onSaved }) {
  const dispatch = useDispatch();
  const teamId = useSelector((state) => state.auth.teamId);
  const { view, edit } = useSelector(selectDesignPermissions);
  const [fields, setFields] = useState(Object.fromEntries(FIELDS.map(([key]) => [key, project[key] ?? ''])));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  if (!teamId || !view || !edit) return null;

  const info = Object.fromEntries(FIELDS.map(([key]) => [key, fields[key].trim()])
    .filter(([key, value]) => value !== String(project[key] ?? '').trim()));
  const canSave = Boolean(fields.est_project_name.trim()) && Object.keys(info).length > 0;
  async function save(event) {
    event.preventDefault();
    if (!canSave || saving) return;
    setSaving(true);
    setError(null);
    const reply = await dispatch(withDesignApi((api) => api.updateProjectInfo(project.est_project_id, info)));
    setSaving(false);
    if (reply.ok) onSaved();
    else setError(reply.message);
  }

  return <Dialog closeOnBackdrop={false} title="Edit info" onClose={onClose}>
    <div className="space-y-4">
      {error && <div role="alert" className="rounded border border-red-700 bg-red-950 p-3 text-red-200">{error}</div>}
      <form onSubmit={save} className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          {FIELDS.map(([key, label]) => <label key={key} className="space-y-1 text-sm">
            <span>{label}</span>
            <Input aria-label={label} autoFocus={key === 'est_project_name'} required={key === 'est_project_name'} value={fields[key]} disabled={saving} onChange={(event) => setFields((values) => ({ ...values, [key]: event.target.value }))} className="w-full" />
          </label>)}
        </div>
        <div className="flex justify-end gap-2">
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={!canSave || saving} variant="primary">Save</Button>
        </div>
      </form>
    </div>
  </Dialog>;
}
