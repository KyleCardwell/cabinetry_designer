import { useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { withDesignApi } from '../elevation/store/cloudThunks.js';
import { projectAddress } from '../elevation/model/designProjects.js';
import { selectDesignPermissions } from '../store/permissions.js';
import { Button, Dialog, Input } from '../ui/index.js';

const FIELDS = [['est_project_name', 'Project name'], ['est_client_name', 'Client'], ['street', 'Street'], ['city', 'City'], ['state', 'State'], ['zip', 'Zip']];

export default function NewProjectDialog({ onClose, onCreated }) {
  const dispatch = useDispatch();
  const teamId = useSelector((state) => state.auth.teamId);
  const { view, edit } = useSelector(selectDesignPermissions);
  const [tab, setTab] = useState('new');
  const [fields, setFields] = useState({});
  const [searchRequest, setSearchRequest] = useState({ value: '', delay: 0 });
  const { value: search, delay } = searchRequest;
  const [rows, setRows] = useState([]);
  const [selected, setSelected] = useState(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    if (tab !== 'estimate' || !teamId || !view || !edit) return;
    let active = true;
    setLoading(true);
    setLoadError(null);
    async function load() {
      const reply = await dispatch(withDesignApi((api) => api.listAttachableProjects(teamId, search)));
      if (!active) return;
      if (reply.ok) setRows(reply.rows);
      else setLoadError(reply.message);
      setLoading(false);
    }
    const timer = delay ? setTimeout(load, delay) : null;
    if (!delay) load();
    return () => { active = false; clearTimeout(timer); };
  }, [dispatch, teamId, view, edit, tab, search, delay, reload]);

  if (!teamId || !view || !edit) return null;

  const canCreate = tab === 'new' ? Boolean(fields.est_project_name?.trim()) : selected !== null && !loading && !loadError;
  async function create(event) {
    event.preventDefault();
    if (!canCreate || saving) return;
    setSaving(true);
    setError(null);
    const options = { teamId, phaseName: 'Phase 1' };
    if (tab === 'new') {
      options.project = Object.fromEntries(FIELDS.map(([key]) => [key, (fields[key] ?? '').trim()]).filter(([, value]) => value));
    } else options.estProjectId = selected;
    const reply = await dispatch(withDesignApi((api) => api.createProject(options)));
    setSaving(false);
    if (reply.ok) onCreated(reply.est_project_id);
    else setError(reply.message);
  }

  function switchTab(next) {
    if (next === tab) return;
    setTab(next);
    setSearchRequest({ value: '', delay: 0 });
    setSelected(null);
    setRows([]);
    setError(null);
    setLoadError(null);
  }

  return (
    <Dialog closeOnBackdrop={false} title="New project" onClose={onClose}>
      <div className="space-y-4">
        <div role="tablist" aria-label="Project source" className="flex gap-2">
          {[['new', 'New project'], ['estimate', 'From an estimate project']].map(([value, label]) => (
            <button key={value} id={`project-tab-${value}`} type="button" role="tab" aria-selected={tab === value} aria-controls="project-source-panel" disabled={saving} className={`rounded border border-gray-600 px-4 py-2 hover:bg-gray-700 disabled:opacity-50 ${tab === value ? 'bg-gray-700' : ''}`} onClick={() => switchTab(value)}>{label}</button>
          ))}
        </div>
        {error && <div role="alert" className="rounded border border-red-700 bg-red-950 p-3 text-red-200">{error}</div>}
        <form onSubmit={create} className="space-y-4">
          <div id="project-source-panel" role="tabpanel" aria-labelledby={`project-tab-${tab}`}>
            {tab === 'new' ? (
              <div className="grid grid-cols-2 gap-3">
                {FIELDS.map(([key, label]) => <label key={key} className="space-y-1 text-sm">
                  <span>{label}</span>
                  <Input aria-label={label} autoFocus={key === 'est_project_name'} required={key === 'est_project_name'} value={fields[key] ?? ''} disabled={saving} onChange={(event) => setFields((values) => ({ ...values, [key]: event.target.value }))} className="w-full" />
                </label>)}
              </div>
            ) : (
              <div className="space-y-3">
                <Input autoFocus aria-label="Search estimate projects" type="search" placeholder="Search estimate projects" value={search} disabled={saving} onChange={(event) => { setSearchRequest({ value: event.target.value, delay: 300 }); setSelected(null); }} className="w-full" />
                {loadError && <div role="alert" className="rounded border border-red-700 bg-red-950 p-3 text-red-200">
                  {loadError}<Button variant="link" className="ml-4" onClick={() => setReload((value) => value + 1)}>Retry</Button>
                </div>}
                {loading ? <p role="status">Loading estimate projects…</p> : !loadError && <div className="max-h-64 overflow-auto space-y-2">
                  {rows.map((row) => <Button key={row.est_project_id} aria-pressed={selected === row.est_project_id} disabled={saving} onClick={() => setSelected(row.est_project_id)} className={`w-full text-left ${selected === row.est_project_id ? 'border-blue-500 bg-gray-700' : 'border-gray-600'}`}>
                    <span className="block font-medium">{row.est_project_name}</span>
                    <span className="block text-sm text-gray-400">{row.est_client_name}</span>
                    <span className="block text-sm text-gray-400">{projectAddress({ street: row.street, city: row.city })}</span>
                  </Button>)}
                  {rows.length === 0 && <p className="text-sm text-gray-400">No estimate projects found.</p>}
                </div>}
              </div>
            )}
          </div>
          <div className="flex justify-end gap-2">
            <Button onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={!canCreate || saving} variant="primary">{tab === 'new' ? 'Create' : 'Add to designer'}</Button>
          </div>
        </form>
      </div>
    </Dialog>
  );
}
