import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../constants.js';
import { VERIFY_KEYS } from '../profile.js';
import { groupsFor } from '../settingGroups.js';
import { cleanOverrides, resolveSetting, withOverride } from '../settingsResolve.js';
import { LIBRARY_KEYS, PREF_KEYS, SETTING_LEVELS, SETTINGS_REGISTRY, allowedAt, registryEntry } from '../settingsRegistry.js';

function leaves(values, prefix = '') {
  return Object.entries(values).flatMap(([key, value]) => {
    const path = prefix ? `${prefix}.${key}` : key;
    return value !== null && typeof value === 'object' ? leaves(value, path) : [path];
  });
}

describe('corner door settings (CC3.1)', () => {
  it('defaults the door gap, diagonal reveal and door arrangement', () => {
    expect(DEFAULT_SETTINGS).toMatchObject({
      cornerDoorGap: 0.125, cornerDiagonalReveal: 0.125, cornerDoors: 'equal',
    });
  });

  it('registers the labels, kinds, choices and room inheritance', () => {
    for (const [key, label, kind, value] of [
      ['cornerDoorGap', 'Corner 90 door gap', 'number', 0.125],
      ['cornerDiagonalReveal', 'Corner 45 door reveal', 'number', 0.125],
      ['cornerDoors', 'Corner 90 doors', 'choice', 'equal'],
    ]) {
      expect(registryEntry(key)).toEqual({ key, label, kind, lowest: 'room',
        ...(kind === 'choice' ? { choices: ['equal', 'a_long', 'b_long'] } : {}),
      });
      expect(resolveSetting(key).value).toBe(value);
      for (const level of ['team', 'project', 'phase', 'room']) {
        const pick = kind === 'choice' ? 'a_long' : 0.25;
        expect(cleanOverrides({ [key]: pick }, level)).toEqual({ [key]: pick });
        expect(resolveSetting(key, [{ level, values: { [key]: pick } }]).value).toBe(pick);
      }
      for (const level of ['wall', 'run', 'cabinet', 'face']) expect(allowedAt(key, level)).toBe(false);
      expect(groupsFor('room').find(({ id }) => id === 'fillers-corners').keys).toContain(key);
    }
    expect(cleanOverrides({ cornerDoors: 'x' }, 'room')).toEqual({});
  });
});

it('registers wood top corners with Miter default and inheritance through room scope (PT2)', () => {
  const key = 'woodTopCorner';
  expect(registryEntry(key)).toEqual({ key, label: 'Wood top corners', kind: 'choice',
    lowest: 'room', choices: ['miter', 'butt'] });
  expect(resolveSetting(key).value).toBe('miter');
  for (const level of ['team', 'project', 'phase', 'room']) {
    expect(cleanOverrides({ [key]: 'butt' }, level)).toEqual({ [key]: 'butt' });
    expect(resolveSetting(key, [{ level, values: { [key]: 'butt' } }]).value).toBe('butt');
    expect(groupsFor(level).find(({ id }) => id === 'runs-ends').keys).toContain(key);
  }
  for (const level of ['wall', 'run', 'cabinet', 'face']) expect(allowedAt(key, level)).toBe(false);
  expect(cleanOverrides({ [key]: 'cope' }, 'room')).toEqual({});
});

describe('settings registry (DB1)', () => {
  it('registers 197 settings leaves with project-level verify flags (MT4)', () => {
    const settings = Object.fromEntries(Object.entries(DEFAULT_SETTINGS)
      .filter(([key]) => ![...LIBRARY_KEYS, ...PREF_KEYS].includes(key)));
    const keys = SETTINGS_REGISTRY.map(({ key }) => key);
    const verifyKeys = Object.values(VERIFY_KEYS).map((flag) => `defaultProfile.${flag}`);
    expect(keys.toSorted()).toEqual([...leaves(settings), ...verifyKeys].toSorted());
    expect(new Set(keys).size).toBe(197);
    expect(DEFAULT_SETTINGS.scribe).toBe(0.5);
    expect(registryEntry('scribe')).toMatchObject({ label: 'Scribe', kind: 'number' });
    for (const key of ['furnitureBaseScribe', 'woodTopScribe']) {
      expect(DEFAULT_SETTINGS).not.toHaveProperty(key);
      expect(registryEntry(key)).toBeUndefined();
    }
    expect(SETTINGS_REGISTRY.filter(({ key }) => allowedAt(key, 'room'))).toHaveLength(121);
    expect(SETTINGS_REGISTRY.filter(({ lowest }) => lowest === 'team')).toHaveLength(21);
  });

  it('provides labels, kinds, choices, and managed metadata for every leaf', () => {
    for (const entry of SETTINGS_REGISTRY) {
      expect(entry.label).toEqual(expect.any(String));
      expect(entry.label.length).toBeGreaterThan(0);
      expect(['number', 'bool', 'choice', 'id', 'text', 'pull', 'slide']).toContain(entry.kind);
      expect(SETTING_LEVELS).toContain(entry.lowest);
      if (entry.highest) expect(SETTING_LEVELS).toContain(entry.highest);
      if (entry.kind === 'choice') expect(entry.choices.length).toBeGreaterThan(0);
      expect(registryEntry(entry.key)).toBe(entry);
    }
    expect(SETTINGS_REGISTRY.filter(({ lowest }) => lowest === 'wall')).toHaveLength(24);
    expect(SETTINGS_REGISTRY.filter(({ lowest }) => lowest === 'face')).toHaveLength(18);
    expect(SETTINGS_REGISTRY.filter(({ lowest }) => lowest === 'cabinet')).toHaveLength(2);
    expect(SETTINGS_REGISTRY.filter(({ managedBy }) => managedBy)).toHaveLength(45);
    expect(registryEntry('defaultProfile.nosingProfileId').kind).toBe('id');
    expect(registryEntry('drawerSlideId')).toEqual({
      key: 'drawerSlideId', label: 'Drawer slide', kind: 'slide', lowest: 'room',
    });
    expect(registryEntry('sheetThickness')).toEqual({
      key: 'sheetThickness', label: 'Sheet thickness', kind: 'number', lowest: 'room',
    });
    expect(registryEntry('defaultStyle.cabinetStyleId').choices).toEqual([13, 14, 15]);
  });

  it('allows the declared override levels and rejects managed room edits', () => {
    expect(SETTING_LEVELS).toEqual(['team', 'project', 'phase', 'room', 'wall', 'run', 'cabinet', 'face']);
    expect([allowedAt('baseDepth', 'room'), allowedAt('doorPanelDefault', 'room'), allowedAt('doorPanelDefault', 'team')])
      .toEqual([true, false, true]);
    for (const level of ['team', 'project', 'phase', 'room']) expect(allowedAt('roundTo', level)).toBe(true);
    for (const level of ['wall', 'run', 'cabinet', 'face', 'bogus']) expect(allowedAt('roundTo', level)).toBe(false);
    for (const entry of SETTINGS_REGISTRY.filter(({ managedBy }) => managedBy)) {
      expect(allowedAt(entry.key, 'team')).toBe(entry.highest !== 'project');
      for (const level of ['project', 'phase']) expect(allowedAt(entry.key, level)).toBe(true);
      for (const level of ['room', 'wall', 'run', 'cabinet', 'face']) expect(allowedAt(entry.key, level)).toBe(false);
    }
  });

  it('excludes the library, all seven prefs, and unknown keys', () => {
    expect(LIBRARY_KEYS).toEqual(['teamDoorStyle', 'vendors', 'doorDesigns', 'sectionProfiles', 'shapes', 'pulls', 'slides', 'accessories', 'materials']);
    expect(PREF_KEYS).toEqual(['orthoWalls', 'showPartNumbers', 'plotScale', 'paperSize', 'planGrid', 'openingSnap', 'cornerSnapDistance']);
    for (const key of [...LIBRARY_KEYS, ...PREF_KEYS, 'bogus', 'insetFrame']) {
      expect(registryEntry(key)).toBeUndefined();
      expect(allowedAt(key, 'team')).toBe(false);
    }
  });
});

it('registers roll-out defaults with labels, room inheritance and reset (IN9)', () => {
  for (const [key, value, label] of [
    ['rolloutHeight', 4.25, 'Roll-out height'], ['rolloutSpacer', 1.25, 'Roll-out hinge spacer'],
  ]) {
    expect(DEFAULT_SETTINGS[key]).toBe(value);
    expect(registryEntry(key)).toEqual({ key, label, kind: 'number', lowest: 'room' });
    expect(resolveSetting(key)).toEqual({ value, source: { level: 'default' } });
    const chain = ['team', 'project', 'phase', 'room'].map((level, index) => ({ level, values: { [key]: value + index + 1 } }));
    for (let index = 0; index < chain.length; index += 1) {
      expect(cleanOverrides(chain[index].values, chain[index].level)).toEqual(chain[index].values);
      expect(resolveSetting(key, chain.slice(0, index + 1)))
        .toEqual({ value: value + index + 1, source: { level: chain[index].level } });
    }
    chain[3].values = withOverride(chain[3].values, key, null);
    expect(resolveSetting(key, chain)).toEqual({ value: value + 3, source: { level: 'phase' } });
    for (const level of ['wall', 'run', 'cabinet', 'face']) {
      expect(allowedAt(key, level)).toBe(false);
      expect(cleanOverrides({ [key]: value }, level)).toEqual({});
    }
  }
});

it('/ IN13b registers the shelf defaults and inherits/resets them through the room level (IN8)', () => {
  const defaults = {
    floatingShelfSpacing: 11, shelfSpacing: 11, shelfWidthClearance: 1 / 16, zoneGap: 1, shelfSetback: 1 / 8,
    glassShelfThickness: 1 / 4, shelfNosingHeight: 1.5, shelfNosingThickness: 13 / 16,
    foldedNosingExtra: 2, shoeShelfAngle: 12, shoeShelfClear: 6,
  };
  expect(registryEntry('floatingShelfSpacing').label).toBe('Min clear between floating shelves');
  expect(registryEntry('zoneGap').label).toBe('Side-by-side zone gap');
  for (const [key, value] of Object.entries(defaults)) {
    expect(DEFAULT_SETTINGS[key]).toBe(value);
    expect(registryEntry(key)).toMatchObject({ kind: 'number', lowest: 'room' });
    expect(resolveSetting(key)).toEqual({ value, source: { level: 'default' } });
    const chain = ['team', 'project', 'phase', 'room'].map((level, i) => ({ level, values: { [key]: value + i + 1 } }));
    for (let i = 0; i < chain.length; i += 1) {
      expect(allowedAt(key, chain[i].level)).toBe(true);
      expect(cleanOverrides(chain[i].values, chain[i].level)).toEqual(chain[i].values);
      expect(resolveSetting(key, chain.slice(0, i + 1)))
        .toEqual({ value: value + i + 1, source: { level: chain[i].level } });
    }
    chain[3].values = withOverride(chain[3].values, key, null);
    expect(resolveSetting(key, chain)).toEqual({ value: value + 3, source: { level: 'phase' } });
    for (const level of ['wall', 'run', 'cabinet', 'face']) {
      expect(allowedAt(key, level)).toBe(false);
      expect(cleanOverrides({ [key]: value }, level)).toEqual({});
    }
  }
});


it('registers ProBox text defaults through room scope and company address only at team scope (IN11a)', () => {
  const defaults = {
    sideMaterial: 'Baltic Birch Ply', sideThickness: '5/8"', bottomMaterial: '1/4" Baltic Birch Ply',
    topEdge: 'Flat Flush', bottomPlacement: 'Standard', assembly: 'Pre-finished & assembled',
    comments: 'Cross Grain Bottoms',
  };
  const labels = ['Box side material', 'Box side thickness', 'Box bottom material', 'Box top edge',
    'Box bottom placement', 'Box assembly & finish', 'Box order comments'];
  expect(DEFAULT_SETTINGS.drawerBoxOrder).toEqual(defaults);
  Object.entries(defaults).forEach(([leaf, value], index) => {
    const key = `drawerBoxOrder.${leaf}`;
    expect(registryEntry(key)).toEqual({ key, label: labels[index], kind: 'text', lowest: 'room' });
    expect(resolveSetting(key).value).toBe(value);
    const chain = ['team', 'project', 'phase', 'room'].map((level) => ({
      level, values: { drawerBoxOrder: { [leaf]: `${level} pick` } },
    }));
    chain.forEach((layer, i) => {
      expect(cleanOverrides(layer.values, layer.level)).toEqual(layer.values);
      expect(resolveSetting(key, chain.slice(0, i + 1)).value).toBe(`${layer.level} pick`);
    });
    chain[3].values = withOverride(chain[3].values, key, null);
    expect(resolveSetting(key, chain).value).toBe('phase pick');
    for (const level of ['wall', 'run', 'cabinet', 'face']) {
      expect(allowedAt(key, level)).toBe(false);
      expect(cleanOverrides({ drawerBoxOrder: { [leaf]: 'Custom' } }, level)).toEqual({});
    }
  });
  for (const [leaf, label] of [['companyAddress', 'Address'], ['companyCity', 'City'],
    ['companyState', 'State'], ['companyZip', 'Zip'], ['paintGradeDoorWood', 'Paint grade 5-piece wood']]) {
    const key = `report.${leaf}`;
    const fallback = leaf === 'paintGradeDoorWood' ? 'MAPLE/MDF' : '';
    expect(DEFAULT_SETTINGS.report[leaf]).toBe(fallback);
    expect(registryEntry(key)).toEqual({ key, label, kind: 'text', lowest: 'team' });
    expect(cleanOverrides({ report: { [leaf]: 'Shop' } }, 'team')).toEqual({ report: { [leaf]: 'Shop' } });
    for (const level of ['project', 'phase', 'room', 'wall', 'run', 'cabinet', 'face']) {
      expect(allowedAt(key, level)).toBe(false);
      expect(cleanOverrides({ report: { [leaf]: 'Other' } }, level)).toEqual({});
      expect(resolveSetting(key, [{ level, values: { report: { [leaf]: 'Other' } } }]).value).toBe(fallback);
    }
  }
});

it('registers leg panel defaults with labels, room inheritance and Runs & ends grouping (SH7.2)', () => {
  for (const [key, value, label] of [
    ['legPanelReveal', 0.25, 'Leg panel reveal'],
    ['legPanelTopClearance', 0, 'Leg panel top clearance'],
    ['legPanelBottomClearance', 0, 'Leg panel bottom clearance'],
  ]) {
    expect(DEFAULT_SETTINGS[key]).toBe(value);
    expect(registryEntry(key)).toEqual({ key, label, kind: 'number', lowest: 'room' });
    expect(resolveSetting(key)).toEqual({ value, source: { level: 'default' } });
    const chain = ['team', 'project', 'phase', 'room'].map((level, i) => ({ level, values: { [key]: i + 1 } }));
    chain.forEach((layer, i) => {
      expect(cleanOverrides(layer.values, layer.level)).toEqual(layer.values);
      expect(resolveSetting(key, chain.slice(0, i + 1))).toEqual({ value: i + 1, source: { level: layer.level } });
      expect(groupsFor(layer.level).find(({ id }) => id === 'runs-ends').keys).toContain(key);
    });
    for (const level of ['wall', 'run', 'cabinet', 'face']) expect(allowedAt(key, level)).toBe(false);
  }
});

it('registers leg panel return depth through room scope in Runs & ends (SH7.3)', () => {
  const key = 'legPanelReturnDepth';
  expect(DEFAULT_SETTINGS[key]).toBe(4.5);
  expect(registryEntry(key)).toEqual({ key, label: 'Leg panel return depth', kind: 'number', lowest: 'room' });
  expect(resolveSetting(key)).toEqual({ value: 4.5, source: { level: 'default' } });
  const chain = ['team', 'project', 'phase', 'room'].map((level, i) => ({ level, values: { [key]: i + 2 } }));
  chain.forEach((layer, i) => {
    expect(cleanOverrides(layer.values, layer.level)).toEqual(layer.values);
    expect(resolveSetting(key, chain.slice(0, i + 1))).toEqual({ value: i + 2, source: { level: layer.level } });
    expect(groupsFor(layer.level).find(({ id }) => id === 'runs-ends').keys).toContain(key);
  });
  for (const level of ['wall', 'run', 'cabinet', 'face']) expect(allowedAt(key, level)).toBe(false);
});

it('registers square leg dimensions with defaults and Runs & ends inheritance through room scope (SH7.4)', () => {
  for (const [key, label] of [['squareLegWidth', 'Square leg width'], ['squareLegDepth', 'Square leg depth']]) {
    expect(DEFAULT_SETTINGS[key]).toBe(3);
    expect(registryEntry(key)).toEqual({ key, label, kind: 'number', lowest: 'room' });
    expect(resolveSetting(key)).toEqual({ value: 3, source: { level: 'default' } });
    const chain = ['team', 'project', 'phase', 'room'].map((level, i) => ({ level, values: { [key]: i + 1 } }));
    chain.forEach((layer, i) => {
      expect(cleanOverrides(layer.values, layer.level)).toEqual(layer.values);
      expect(resolveSetting(key, chain.slice(0, i + 1))).toEqual({ value: i + 1, source: { level: layer.level } });
      expect(groupsFor(layer.level).find(({ id }) => id === 'runs-ends').keys).toContain(key);
    });
    chain[3].values = withOverride(chain[3].values, key, null);
    expect(resolveSetting(key, chain)).toEqual({ value: 3, source: { level: 'phase' } });
    for (const level of ['wall', 'run', 'cabinet', 'face']) expect(allowedAt(key, level)).toBe(false);
  }
});
