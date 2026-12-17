import { groupsFor } from './settingGroups.js';
import { BAND_SETTING_KEYS, bandFieldsFor } from './heightBands.js';
import { allowedAt } from './settingsRegistry.js';
import { NULL_PROFILE_PICKS, VERIFY_KEYS } from './profile.js';

export function countOverrides(keys, overrides) {
  return keys.filter((key) => {
    const value = key.split('.').reduce((parent, part) => parent?.[part], overrides);
    return (value != null && value !== '')
      || (value === null && key.startsWith('defaultProfile.')
        && NULL_PROFILE_PICKS.includes(key.slice('defaultProfile.'.length)));
  }).length;
}

export function layerProfileCount(values) {
  return Object.entries(values?.defaultProfile ?? {})
    .filter(([key, value]) => value !== undefined && !Object.values(VERIFY_KEYS).includes(key)).length;
}

const SECTIONS = [
  { id: 'finishes', label: 'Doors & finishes', blocks: [
    { type: 'doorStyles' }, { type: 'finishGroups' }, { type: 'boxes' },
  ] },
  { id: 'heights', label: 'Heights & moldings', blocks: [
    { type: 'heights' }, { type: 'group', groupId: 'bases-tops-bands' },
  ] },
  { id: 'cabinets', label: 'Cabinets & runs', blocks: [
    { type: 'group', groupId: 'cabinets-depths' },
    { type: 'group', groupId: 'runs-ends' },
    { type: 'group', groupId: 'inset-face-frame' },
  ] },
  { id: 'fillers', label: 'Fillers & reveals', blocks: [
    { type: 'group', groupId: 'fillers-corners' }, { type: 'group', groupId: 'reveals' },
  ] },
  { id: 'interiors', label: 'Drawers & shelves', blocks: [
    { type: 'group', groupId: 'drawer-boxes' }, { type: 'group', groupId: 'shelves' },
  ] },
  { id: 'pulls', label: 'Pulls', blocks: [{ type: 'group', groupId: 'pulls' }] },
  { id: 'room', label: 'Walls & openings', blocks: [
    { type: 'group', groupId: 'walls' }, { type: 'group', groupId: 'openings-soffits' },
  ] },
  { id: 'reports', label: 'Reports & shipping', blocks: [
    { type: 'group', groupId: 'reports' }, { type: 'group', groupId: 'shipping' },
    { type: 'group', groupId: 'alpha-order' },
  ] },
];

export function settingSections(level) {
  const groups = new Map(groupsFor(level).map(({ id, keys }) =>
    [id, keys.filter((key) => !BAND_SETTING_KEYS.includes(key))]));
  return SECTIONS.map((section) => ({
    ...section,
    blocks: section.blocks.flatMap((block) => {
      if (block.type === 'group') {
        const keys = groups.get(block.groupId) ?? [];
        return keys.length ? [{ ...block, keys }] : [];
      }
      if (block.type === 'heights') {
        return bandFieldsFor(level).length
          ? [{ ...block, keys: BAND_SETTING_KEYS.filter((key) => allowedAt(key, level)) }] : [];
      }
      return ['project', 'phase'].includes(level) ? [{ ...block }] : [];
    }),
  })).filter(({ blocks }) => blocks.length > 0);
}

export function sectionCounts(level, values) {
  return Object.fromEntries(settingSections(level).map(({ id, blocks }) => {
    if (id === 'finishes') {
      return [id, (values?.doorStyles?.length ?? 0) + (values?.finishGroups?.length ?? 0)
        + countOverrides(['doorStyleId', 'drawerFrontStyleId', 'panelStyleId', 'boxMaterial', 'finishGroupId'], values)];
    }
    const keys = [...new Set(blocks.flatMap((block) => block.keys ?? []))];
    return [id, countOverrides(keys, values) + (id === 'heights' ? layerProfileCount(values) : 0)];
  }));
}
