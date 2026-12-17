import { useState } from 'react';
import { useSelector } from 'react-redux';
import { groupsFor } from '../model/settingGroups.js';
import { registryEntry } from '../model/settingsRegistry.js';
import { countOverrides } from '../model/settingSections.js';
import SettingField from './SettingField.jsx';

export function matchingSettingGroups(scope, exclude = [], query = '') {
  const search = query.trim().toLowerCase();
  return groupsFor(scope)
    .map((group) => {
      const keys = group.keys.filter((key) => !exclude.includes(key));
      const matchingKeys = group.label.toLowerCase().includes(search)
        ? keys : keys.filter((key) => registryEntry(key).label.toLowerCase().includes(search));
      return { ...group, keys, matchingKeys };
    })
    .filter(({ matchingKeys }) => matchingKeys.length > 0);
}

export default function SettingGroups({ scope, exclude = [], query = '', groupIds, collapsible = true, className = 'space-y-3' }) {
  const [openGroups, setOpenGroups] = useState({});
  const { rooms, activeRoomId, layers } = useSelector((state) => state.elevation);
  const room = rooms.find(({ id }) => id === activeRoomId);
  const overrides = scope === 'room' ? room?.settingsOverrides : layers?.[scope]?.values;

  const groups = matchingSettingGroups(scope, exclude, query)
    .filter((group) => !groupIds || groupIds.includes(group.id));
  const searching = query.trim().length > 0;

  return (
    <div className={className}>
      {groups.map((group) => {
        const open = !collapsible || searching || Boolean(openGroups[group.id]);
        const count = countOverrides(group.keys, overrides);
        return (
          <section key={group.id} className="min-w-0">
            {collapsible ? <button
              type="button"
              aria-expanded={open}
              onClick={() => {
                if (!searching) setOpenGroups((current) => ({ ...current, [group.id]: !current[group.id] }));
              }}
              className="flex w-full items-center justify-between gap-2 text-xs font-semibold text-gray-300"
            >
              <span>{group.label}</span>
              {count > 0 && <span className="text-teal-400">{count} overridden</span>}
              <span className="text-gray-500" aria-hidden="true">{open ? '−' : '+'}</span>
            </button> : <h3 className="text-sm font-semibold text-gray-300">{group.label}</h3>}
            {open && (
              <div className="mt-3 grid max-w-[640px] grid-cols-2 gap-2">
                {group.matchingKeys.map((key) => <SettingField key={key} settingKey={key} scope={scope} />)}
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}
