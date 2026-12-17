import { useEffect, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { cloudSync } from '../elevation/store/cloudSync.js';
import { openCloudWorkspace, openLocalWorkspace } from '../elevation/store/cloudThunks.js';
import { SANDBOX_ENABLED } from '../sandbox.js';
import { SaveNotices, SaveStatus } from './SaveStatus.jsx';

const TAB = 'px-3 py-1 text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-50';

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
  const loading = Boolean(workspace?.loading || busy || (autoOpen && !isCloud && !workspace?.error));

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
        {(isCloud || loading) && (
          <SaveStatus loading={loading} readOnly={isCloud && !cloud?.permissions?.manage} cloud={cloud} />
        )}
        {manageNote && isCloud && !cloud?.permissions?.manage && (
          <span className="text-xs text-amber-300">View only — changing the shop library needs team-management permission.</span>
        )}
      </div>

      {SANDBOX_ENABLED && source === 'local' && allowSwitch && (
        <p className="text-xs text-gray-500">Editing this browser&apos;s sandbox (the Elevation Lab&apos;s library and settings). Nothing here reaches the shop data.</p>
      )}
      <SaveNotices workspace={workspace} message={isCloud ? message : null} cloud={cloud} onReload={openShop} />
    </div>
  );
}
