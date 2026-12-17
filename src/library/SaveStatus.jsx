import { cloudSync } from '../elevation/store/cloudSync.js';
import { Button, Notice } from '../ui/index.js';

function when(timestamp) {
  if (!timestamp) return '';
  const date = new Date(timestamp);
  return Number.isNaN(date.getTime()) ? '' : ` at ${date.toLocaleString()}`;
}

export function SaveStatus({ loading = false, readOnly = false, cloud }) {
  const pending = cloud?.pending ?? 0;
  const stuck = Boolean(cloud?.conflict || cloud?.error);
  let text = 'All changes saved';
  let color = 'text-teal-400';
  let canSave = false;

  if (loading) {
    text = 'Loading…';
    color = 'text-gray-400';
  } else if (readOnly) {
    text = 'View only';
    color = 'text-gray-400';
  } else if (stuck) {
    text = 'Not saved';
    color = 'text-red-400';
  } else if (cloud?.sending) {
    text = 'Saving…';
    color = 'text-gray-400';
  } else if (pending > 0) {
    text = 'Unsaved changes';
    color = 'text-amber-300';
    canSave = true;
  }

  return (
    <span className="inline-flex items-center gap-2 text-xs">
      <span className={color}>{text}</span>
      {(loading || !readOnly) && (
        <Button size="sm" disabled={!canSave} onClick={() => cloudSync.flush()}>Save now</Button>
      )}
    </span>
  );
}

export function SaveNotices({ workspace, message, cloud, onReload }) {
  const pending = cloud?.pending ?? 0;
  const sending = Boolean(cloud?.sending);

  return (
    <>
      {workspace?.error && <Notice tone="error">{workspace.error}</Notice>}
      {message && <Notice>{message}</Notice>}

      {cloud?.conflict && (
        <Notice tone="warn" actions={<Button size="sm" onClick={onReload}>Reload shop data</Button>}>
          <span>
            {cloud.conflict.what} {cloud.conflict.updatedByName ? `were changed by ${cloud.conflict.updatedByName}` : 'were changed somewhere else'}
            {when(cloud.conflict.updatedAt)}. Your change to it wasn&apos;t saved.
          </span>
          {pending > 0 && <p className="mt-1 text-xs">{sending ? 'Other changes are still saving; reload after they finish.' : 'Other changes haven\'t been saved yet; reload after they save.'}</p>}
        </Notice>
      )}
      {cloud?.error && (
        <Notice tone="error" actions={<Button size="sm" onClick={() => cloudSync.retry()}>Retry</Button>}>
          <span>Couldn&apos;t save {cloud.error.what}: {cloud.error.message}</span>
        </Notice>
      )}
    </>
  );
}
