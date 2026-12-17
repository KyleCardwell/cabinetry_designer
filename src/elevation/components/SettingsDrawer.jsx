import { useEffect, useRef, useState } from 'react';
import { useSelector } from 'react-redux';
import { BAND_SETTING_KEYS, bandFieldsFor, matchingBandFields } from '../model/heightBands.js';
import { matchingLeftPanel } from '../model/leftPanelIndex.js';
import { resolveProfile } from '../model/profile.js';
import { matchingSettingGroups } from '../model/settingSections.js';
import { selectSettings } from '../store/selectors.js';
import SettingGroups from './SettingGroups.jsx';
import ViewPrefsFields, { hasMatchingViewPrefs } from './ViewPrefsFields.jsx';
import PanelSection from './panel/PanelSection.jsx';
import usePanelState from './panel/usePanelState.js';
import RoomHeightsPanel from './RoomHeightsPanel.jsx';
import ShopHeightsPanel from './ShopHeightsPanel.jsx';

const GROUP_GRID = 'grid grid-cols-1 gap-4 [@container(min-width:600px)]:grid-cols-2';

function LeftPanelMatch({ match, query, onClose }) {
  const [, setOpen] = usePanelState(match.id, match.id !== 'left.parts');
  const titleMatch = match.title.toLowerCase().includes(query.trim().toLowerCase());
  const navigate = () => {
    setOpen(true);
    onClose();
    requestAnimationFrame(() => {
      document.querySelector(`[data-panel-id="${match.id}"]`)?.scrollIntoView({ block: 'start' });
    });
  };
  return (
    <button type="button" onClick={navigate} className="block w-full rounded px-2 py-1.5 text-left text-sm text-gray-300 hover:bg-gray-700">
      {match.title}{!titleMatch && ` — ${match.labels.join(', ')}`}
    </button>
  );
}

export default function SettingsDrawer({ shopStandards = true, readOnly = false }) {
  const [open, setOpen] = usePanelState('settingsDrawer', false);
  const [query, setQuery] = useState('');
  const searchRef = useRef(null);
  const room = useSelector(({ elevation }) => elevation.rooms.find(({ id }) => id === elevation.activeRoomId));
  const settings = useSelector(selectSettings);
  const shopSettings = useSelector(({ elevation }) => elevation.settings);
  const searching = query.trim().length > 0;
  const roomMatch = Boolean(room) && matchingSettingGroups('room', BAND_SETTING_KEYS, query).length > 0;
  const roomHeightMatch = Boolean(room) && searching && matchingBandFields(bandFieldsFor('room', {
    furnitureBase: resolveProfile(settings, room).baseKind === 'furniture_base',
  }), query).length > 0;
  const shopMatch = shopStandards && (matchingSettingGroups('team', BAND_SETTING_KEYS, query).length > 0
    || matchingBandFields(bandFieldsFor('shop', {
      furnitureBase: resolveProfile(shopSettings).baseKind === 'furniture_base',
    }), query).length > 0);
  const viewMatch = hasMatchingViewPrefs(query);
  const leftPanelMatches = room && searching ? matchingLeftPanel(query) : [];

  useEffect(() => {
    if (open) searchRef.current?.focus();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, setOpen]);

  if (!open) return null;

  return (
    <aside
      role="dialog"
      aria-label="Settings"
      className="absolute inset-y-0 left-0 z-20 w-[640px] max-w-full overflow-y-auto bg-gray-800 text-gray-100 shadow-xl"
      style={{ containerType: 'inline-size' }}
    >
      <div className="flex items-center justify-between p-4">
        <h2 className="text-sm font-semibold">Settings</h2>
        <button type="button" aria-label="Close settings" onClick={() => setOpen(false)} className="px-2 text-xl text-gray-400">×</button>
      </div>
      <div className="space-y-4 px-4 pb-4">
        <input
          ref={searchRef}
          type="search"
          aria-label="Search settings"
          placeholder="Search settings"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          className="w-full rounded border border-gray-600 bg-gray-900 px-2.5 py-1.5 text-sm focus:border-blue-500 focus:outline-none"
        />
        {room && (
          <fieldset disabled={readOnly} className="contents">
            <div hidden={!roomMatch}>
              <PanelSection id="drawer.room" title="Room settings" forceOpen={searching}>
                <SettingGroups scope="room" exclude={BAND_SETTING_KEYS} query={query} className={GROUP_GRID} />
              </PanelSection>
            </div>
            {roomHeightMatch && (
              <PanelSection id="drawer.heights" title="Room heights" forceOpen={searching}>
                <p className="mb-3 text-xs text-gray-500">Also on the left panel.</p>
                <RoomHeightsPanel query={query} />
              </PanelSection>
            )}
          </fieldset>
        )}
        {shopStandards && (
          <div hidden={!shopMatch}>
            <PanelSection id="drawer.shop" title="Shop standards" forceOpen={searching}>
              <SettingGroups scope="team" exclude={BAND_SETTING_KEYS} query={query} className={GROUP_GRID} />
              <div className="mt-4">
                <h3 className="mb-2 text-xs font-medium text-gray-300">Default height profile</h3>
                <ShopHeightsPanel query={query} />
              </div>
            </PanelSection>
          </div>
        )}
        <div hidden={!viewMatch}>
          <PanelSection id="drawer.view" title="View" forceOpen={searching}>
            <ViewPrefsFields query={query} />
          </PanelSection>
        </div>
        {leftPanelMatches.length > 0 && (
          <div>
            <h3 className="mb-2 text-xs font-semibold text-gray-400">On the left panel</h3>
            {leftPanelMatches.map((match) => (
              <LeftPanelMatch key={match.id} match={match} query={query} onClose={() => setOpen(false)} />
            ))}
          </div>
        )}
        {!roomMatch && !roomHeightMatch && !shopMatch && !viewMatch && leftPanelMatches.length === 0 && <p className="text-sm text-gray-400">No settings match "{query}".</p>}
      </div>
    </aside>
  );
}
