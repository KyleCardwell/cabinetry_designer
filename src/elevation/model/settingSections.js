import { groupsFor } from './settingGroups.js';
import { BAND_SETTING_KEYS, bandFieldsFor, matchingBandFields } from './heightBands.js';
import { allowedAt, registryEntry } from './settingsRegistry.js';
import { NULL_PROFILE_PICKS, VERIFY_KEYS } from './profile.js';
import { DOOR_STYLE_KEYS, findDoorDesign } from './doorStyles.js';
import { allFinishGroups, finishGroupText } from './finishGroups.js';
import { findMaterial } from './materials.js';
import { formatInches } from './units.js';
import { VENDOR_FORM_LABELS } from './vendors.js';
import { hasMatchingViewPrefs } from '../components/ViewPrefsFields.jsx';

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
  const sections = level === 'team' ? [
    ...SECTIONS.map((section) => section.id === 'finishes'
      ? { ...section, blocks: [{ type: 'doorStyleLink' }] } : section),
    { id: 'vendors', label: 'Vendors', blocks: [{ type: 'vendors' }] },
    { id: 'view', label: 'View (not saved)', blocks: [{ type: 'view' }] },
  ] : SECTIONS;
  return sections.map((section) => ({
    ...section,
    blocks: section.blocks.flatMap((block) => {
      if (block.type === 'group') {
        const keys = groups.get(block.groupId) ?? [];
        return keys.length ? [{ ...block, keys }] : [];
      }
      if (block.type === 'heights') {
        return bandFieldsFor(level === 'team' ? 'shop' : level).length
          ? [{ ...block, keys: BAND_SETTING_KEYS.filter((key) => allowedAt(key, level)) }] : [];
      }
      return ['team', 'project', 'phase'].includes(level) ? [{ ...block }] : [];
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

function blockSearchText(type, values, settings) {
  if (type === 'doorStyleLink') return ['Door styles', 'Door thickness'];
  if (type === 'vendors') {
    return ['Vendors', 'Where to order', ...Object.values(VENDOR_FORM_LABELS),
      ...(settings.vendors ?? []).map(({ name }) => name)];
  }
  if (type === 'doorStyles') {
    return ['Door styles', 'Doors', 'Drawer fronts', 'Panels', 'Verify',
      ...(values.doorStyles ?? []).flatMap((style) => [style.name,
        `${style.label} · ${findDoorDesign(style.designId, settings.doorDesigns)?.code ?? style.designId} · ${formatInches(style.thickness)}`])];
  }
  if (type === 'finishGroups') {
    return ['Finish groups', 'Default finish group', 'Material', 'Sheet parts from', 'Finish',
      'Wire brushed', 'Grain', 'Edgeband', ...(values.finishGroups ?? []).map((group) =>
        finishGroupText({ ...group, displayLabel: group.label }, settings.materials))];
  }
  const pick = values.boxMaterial;
  const group = [...(values.finishGroups ?? []), ...allFinishGroups(settings)]
    .find(({ id }) => id === pick?.finishGroupId);
  const materialId = pick?.materialId ?? group?.sheetMaterialId ?? group?.materialId;
  return ['Boxes', 'Box material', 'Box finish', findMaterial(settings.materials, materialId)?.name];
}

function blockCount(type, values) {
  if (type === 'doorStyles') return (values.doorStyles?.length ?? 0) + countOverrides(DOOR_STYLE_KEYS, values);
  if (type === 'finishGroups') return (values.finishGroups?.length ?? 0) + countOverrides(['finishGroupId'], values);
  return countOverrides(['boxMaterial'], values);
}

export function matchingSections(level, { query = '', onlySet = false, values = {}, settings = {} } = {}) {
  if (level === 'team') onlySet = false;
  const search = query.trim().toLowerCase();
  const furnitureBase = (values.defaultProfile?.baseKind ?? settings.defaultProfile?.baseKind) === 'furniture_base';
  return settingSections(level).map((section) => {
    const blockQuery = section.label.toLowerCase().includes(search) ? '' : search;
    const groups = new Map(matchingSettingGroups(level, BAND_SETTING_KEYS, blockQuery)
      .map(({ id, matchingKeys }) => [id, matchingKeys]));
    return {
      ...section,
      blocks: section.blocks.flatMap((block) => {
        if (block.type === 'group') {
          const keys = (groups.get(block.groupId) ?? [])
            .filter((key) => !onlySet || countOverrides([key], values) > 0);
          return keys.length ? [{ ...block, keys }] : [];
        }
        if (block.type === 'heights') {
          const fields = matchingBandFields(bandFieldsFor(level === 'team' ? 'shop' : level, { furnitureBase }), blockQuery)
            .map((band) => ({
              ...band,
              rows: band.rows.map((row) => row.filter(({ key, type }) => !onlySet || (type === 'setting'
                ? countOverrides([key], values) > 0 : values.defaultProfile?.[key] !== undefined)))
                .filter((row) => row.length > 0),
            })).filter(({ rows }) => rows.length > 0);
          const keys = fields.flatMap(({ rows }) => rows.flat()).filter(({ type }) => type === 'setting')
            .map(({ key }) => key);
          return fields.length ? [{ ...block, keys, fields, ...(level === 'team' ? { query: blockQuery } : {}) }] : [];
        }
        if (block.type === 'view') return hasMatchingViewPrefs(blockQuery) ? [{ ...block, query: blockQuery }] : [];
        const matches = blockSearchText(block.type, values, settings)
          .some((text) => text?.toLowerCase().includes(blockQuery));
        return matches && (!onlySet || blockCount(block.type, values) > 0) ? [block] : [];
      }),
    };
  }).filter(({ blocks }) => blocks.length > 0);
}
