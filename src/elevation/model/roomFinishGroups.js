import { activeBuildCache, withBuildCache } from './buildCache.js';
import { finishGroupFinish, finishGroupLevels, finishGroupWood, itemFinishGroup, resolveFinishGroup } from './finishGroups.js';
import { roomParts } from './parts.js';

/** Groups with parts, in numbering order with the room's own group first. */
export function roomFinishGroups(room, settings) {
  return withBuildCache(() => activeBuildCache.byRoom('roomFinishGroups', room, settings, () => {
    const own = resolveFinishGroup(settings, finishGroupLevels({ room }));
    const groups = new Map();
    for (const part of roomParts(room, settings)) {
      const resolved = itemFinishGroup(room, settings, part);
      const id = resolved.group?.id ?? null;
      if (!groups.has(id)) groups.set(id, { id, resolved, partKeys: [] });
      groups.get(id).partKeys.push(part.key);
    }
    if (!groups.size) return [{ id: own.group?.id ?? null, resolved: own, partKeys: [] }];
    const first = own.group ? groups.get(own.group.id) : null;
    return first ? [first, ...[...groups.values()].filter((entry) => entry !== first)] : [...groups.values()];
  }), room);
}

/** Uncut text shared by report headers and drawing specifications. */
export function roomFinishText(room, settings) {
  const groups = roomFinishGroups(room, settings).filter(({ id }) => id !== null);
  const text = (format) => {
    const values = groups.map(({ resolved }) => format(resolved)).filter(Boolean);
    return (values.every((value) => value === values[0]) ? values.slice(0, 1) : values).join(' / ');
  };
  return { wood: text(finishGroupWood), finish: text(finishGroupFinish) };
}
