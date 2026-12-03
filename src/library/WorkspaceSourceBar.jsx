import { useEffect, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { cloudSync } from '../elevation/store/cloudSync.js';
import { openCloudWorkspace, openLocalWorkspace } from '../elevation/store/cloudThunks.js';
import { SANDBOX_ENABLED } from '../sandbox.js';

const TAB = 'px-3 py-1 text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-50';

function when(timestamp) {
  if (!timestamp) return '';
  const date = new Date(timestamp);
  return Number.isNaN(date.getTime()) ? '' : ` at ${date.toLocaleString()}`;
}

/** True when the shop data is open and this user may not change the library / shop standard. */
export function useShopReadOnly() {
  const elevation = useSelector((state) => state.elevation);
  return elevation.source === 'cloud' && !elevation.cloud?.permissions?.manage;
}

/**
 * Keep sandbox content hidden until the shop workspace is open in production. An issued
 * version's frozen library (SPEC-DB8a) is never shown here, in dev either.
 */
export function useSandboxHidden() {
  const source = useSelector((state) => state.elevation.source);
  return source !== 'cloud' && (!SANDBOX_ENABLED || source === 'version');
}

/**
 * Which data the Library and Shop settings pages edit (SPEC-DB4 g): this browser's sandbox
 * (localStorage, what the Elevation Lab uses) or the team's shop data in Supabase. Shows
 * save status, conflicts and errors for the shop data.
 */
export default function WorkspaceSourceBar({ allowSwitch = true, manageNote = true }) {
  const dispatch = useDispatch();
  const { source, cloud, workspace, message } = useSelector((state) => state.elevation);
  const teamId = useSelector((state) => state.auth?.teamId ?? null);
  const [busy, setBusy] = useState(false);
  const openedShop = useRef(false);
  const isCloud = source === 'cloud';
  // Coming from an issued version (SPEC-DB8a): always reopen the live shop data.
  const autoOpen = !SANDBOX_ENABLED || source === 'version';
  const pending = cloud?.pending ?? 0;
  const sending = Boolean(cloud?.sending);
  const stuck = Boolean(cloud?.conflict || cloud?.error);

  useEffect(() => {
    if (!autoOpen || isCloud || workspace?.loading || workspace?.error || openedShop.current) return;
    openedShop.current = true;
    dispatch(openCloudWorkspace());
  }, [dispatch, autoOpen, isCloud, workspace?.loading, workspace?.error]);

  const openShop = async () => {
    setBusy(true);
    await dispatch(openCloudWorkspace());
    setBusy(false);
  };
  const openLocal = async () => {
    setBusy(true);
    await cloudSync.flush();
    dispatch(openLocalWorkspace());
    setBusy(false);
  };

  let status = null;
  if (workspace?.loading || busy || (autoOpen && !isCloud && !workspace?.error)) status = <span className="text-gray-400">Loading…</span>;
  else if (isCloud && sending) status = <span className="text-gray-400">Saving…</span>;
  else if (isCloud && pending > 0 && !stuck) {
    // Waiting out cloudSync's quiet period: nothing has been sent yet.
    status = (
      <>
        <span className="text-amber-300">Unsaved changes</span>
        <button type="button" className="ml-2 rounded border border-gray-600 px-2 py-0.5 hover:bg-gray-700" onClick={() => cloudSync.flush()}>
          Save now
        </button>
      </>
    );
  }
  else if (isCloud && !stuck) status = <span className="text-teal-400">All changes saved</span>;

  return (
    <div className="mb-5 space-y-2">
      <div className="flex flex-wrap items-center gap-3">
        {SANDBOX_ENABLED && allowSwitch && (
          <div className="flex overflow-hidden rounded border border-gray-600" role="group" aria-label="Data source">
            <button
              type="button"
              className={`${TAB} ${!isCloud ? 'bg-gray-700 text-white' : 'text-gray-400 hover:bg-gray-700/60'}`}
              aria-pressed={!isCloud}
              disabled={busy || !isCloud || pending > 0}
              title={pending > 0 ? (sending ? 'Wait for shop changes to finish saving' : 'Shop changes haven\'t been saved yet') : 'The Elevation Lab sandbox, saved in this browser'}
              onClick={openLocal}
            >
              This browser
            </button>
            <button
              type="button"
              className={`${TAB} ${isCloud ? 'bg-gray-700 text-white' : 'text-gray-400 hover:bg-gray-700/60'}`}
              aria-pressed={isCloud}
              disabled={busy || isCloud || !teamId}
              title={teamId ? 'Your team\'s shop data, saved in Supabase' : 'You are not on a team'}
              onClick={openShop}
            >
              Shop (Supabase)
            </button>
          </div>
        )}
        {status && <span className="text-xs">{status}</span>}
        {manageNote && isCloud && !cloud?.permissions?.manage && (
          <span className="text-xs text-amber-300">View only — changing the shop library needs team-management permission.</span>
        )}
      </div>

      {SANDBOX_ENABLED && source === 'local' && allowSwitch && (
        <p className="text-xs text-gray-500">Editing this browser&apos;s sandbox (the Elevation Lab&apos;s library and settings). Nothing here reaches the shop data.</p>
      )}
      {workspace?.error && <p className="rounded border border-red-500/60 bg-red-500/10 px-3 py-2 text-sm text-red-200">{workspace.error}</p>}
      {isCloud && message && <p className="text-xs text-gray-400">{message}</p>}

      {cloud?.conflict && (
        <div className="flex flex-wrap items-center gap-3 rounded border border-amber-500/60 bg-amber-500/10 px-3 py-2 text-sm text-amber-100" role="alert">
          <span>
            {cloud.conflict.what} {cloud.conflict.updatedByName ? `were changed by ${cloud.conflict.updatedByName}` : 'were changed somewhere else'}
            {when(cloud.conflict.updatedAt)}. Your change to it wasn&apos;t saved.
          </span>
          <button type="button" className="rounded border border-amber-400/60 px-2 py-1 text-xs hover:bg-amber-500/20" onClick={openShop}>
            Reload shop data
          </button>
          {pending > 0 && <span className="text-xs">{sending ? 'Other changes are still saving; reload after they finish.' : 'Other changes haven\'t been saved yet; reload after they save.'}</span>}
        </div>
      )}
      {cloud?.error && (
        <div className="flex flex-wrap items-center gap-3 rounded border border-red-500/60 bg-red-500/10 px-3 py-2 text-sm text-red-200" role="alert">
          <span>Couldn&apos;t save {cloud.error.what}: {cloud.error.message}</span>
          <button type="button" className="rounded border border-red-400/60 px-2 py-1 text-xs hover:bg-red-500/20" onClick={() => cloudSync.retry()}>
            Retry
          </button>
        </div>
      )}
    </div>
  );
}
