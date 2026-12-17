import { useDispatch, useSelector } from 'react-redux';
import SettingsView from '../elevation/components/settings/SettingsView.jsx';
import { openCloudWorkspace } from '../elevation/store/cloudThunks.js';
import { SaveNotices, SaveStatus } from '../library/SaveStatus.jsx';
import { selectDesignPermissions } from '../store/permissions.js';
import { Button, Drawer, Notice } from '../ui/index.js';

export default function ProjectSettingsDrawer({ phases, phaseId, loading, error, onRetry, onLevelChange, onClose }) {
  const dispatch = useDispatch();
  const { cloud, workspace, message } = useSelector((state) => state.elevation);
  const { edit } = useSelector(selectDesignPermissions);
  const levels = [
    { id: null, label: 'Project' },
    ...phases.filter((phase) => !phase.archived_at || phase.phase_id === phaseId)
      .map((phase) => ({ id: phase.phase_id, label: phase.name })),
  ];

  return (
    <Drawer
      title={<span className="flex flex-wrap items-center gap-3">
        <span>Settings</span>
        <span role="group" aria-label="Settings level" className="flex flex-wrap items-center gap-2">
          {levels.map(({ id, label }) => <Button
            key={id ?? 'project'}
            aria-pressed={phaseId === id}
            disabled={loading}
            className={phaseId === id ? 'border-teal-500 bg-gray-700' : ''}
            onClick={() => onLevelChange(id)}
          >{label}</Button>)}
        </span>
      </span>}
      onClose={onClose}
      actions={<SaveStatus loading={loading} readOnly={!edit} cloud={cloud} />}
      header={<div className="space-y-2">
        <SaveNotices workspace={workspace} message={message} cloud={cloud} onReload={() => dispatch(openCloudWorkspace())} />
        {error && <Notice tone="error" actions={<Button size="sm" onClick={onRetry}>Retry</Button>}>{error}</Notice>}
      </div>}
    >
      {loading ? <p role="status">Loading settings…</p> : <SettingsView level={phaseId == null ? 'project' : 'phase'} disabled={!edit} />}
    </Drawer>
  );
}
