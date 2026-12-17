import { expect, it } from 'vitest';
import { BAND_SETTING_KEYS } from '../heightBands.js';
import { SETTING_GROUPS, groupsFor } from '../settingGroups.js';
import { settingSections, sectionCounts } from '../settingSections.js';

it.each([
  {
    values: {
      doorStyles: [{ id: 'project:door1' }, { id: 'project:door2' }],
      doorStyleId: 'project:door1', drawerFrontStyleId: 'project:door2',
      boxMaterial: { materialId: 'maple' }, finishGroups: [{ id: 'project:finish1' }],
      finishGroupId: 'project:finish1',
    },
    expected: { finishes: 7 },
  },
  {
    values: { defaultProfile: { crownTop: 100, crownProfileId: 'cr45' }, bandDepths: { countertopOverhang: 1 } },
    expected: { heights: 3 },
  },
  {
    values: { doorPullId: 'pull1', report: { jobNumber: '608', shipCity: 'Provo' } },
    expected: { pulls: 1, reports: 2 },
  },
])('counts values set at the project level: $expected (UI11)', ({ values, expected }) => {
  expect(sectionCounts('project', values)).toEqual({
    finishes: 0, heights: 0, cabinets: 0, fillers: 0, interiors: 0, pulls: 0, room: 0, reports: 0,
    ...expected,
  });
});

it('assigns each setting group to exactly one section with keys allowed at the level (UI11)', () => {
  const allGroupIds = SETTING_GROUPS.map(({ id }) => id).toSorted();
  for (const level of ['project', 'phase', 'room', 'team', 'unknown']) {
    const sections = settingSections(level);
    const groups = sections.flatMap(({ blocks }) => blocks.filter(({ type }) => type === 'group'));
    const expected = groupsFor(level).map(({ id, keys }) => ({
      type: 'group', groupId: id, keys: keys.filter((key) => !BAND_SETTING_KEYS.includes(key)),
    })).filter(({ keys }) => keys.length > 0);
    expect(groups.toSorted((a, b) => a.groupId.localeCompare(b.groupId)))
      .toEqual(expected.toSorted((a, b) => a.groupId.localeCompare(b.groupId)));
    if (level === 'project') {
      expect(groups.map(({ groupId }) => groupId).toSorted()).toEqual(allGroupIds);
    }
    for (const section of sections) expect(section.blocks.length).toBeGreaterThan(0);
  }
});
