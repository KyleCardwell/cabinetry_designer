import { expect, it } from 'vitest';
import { BAND_SETTING_KEYS } from '../heightBands.js';
import { SETTING_GROUPS, groupsFor } from '../settingGroups.js';
import { matchingSections, settingSections, sectionCounts } from '../settingSections.js';

it('finds the whole vendors block by vendor name at the team level (UI15)', () => {
  const settings = { vendors: [{ id: 'custom', name: 'Mountain Woodworks', forms: ['doorOrder'] }] };
  expect(matchingSections('team', { query: '  MOUNTAIN  ', settings })).toEqual([
    { id: 'vendors', label: 'Vendors', blocks: [{ type: 'vendors' }] },
  ]);
});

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

it.each([
  {
    query: 'elephant', onlySet: false,
    expected: [{ id: 'finishes', blocks: [{ type: 'finishGroups' }] }],
  },
  {
    query: 'crown', onlySet: false,
    expected: [{ id: 'heights', blocks: [{ type: 'heights', fields: [{ id: 'crown', keys: [
      'crownTop', 'crownStackHeight', 'crownHeight', 'crownProfileId', 'topMoldHeight',
      'topMoldProfileId', 'topMoldOverhang', 'bandDepths.crownProjection',
    ] }] }] }],
  },
  {
    query: 'overhang', onlySet: false,
    expected: [
      { id: 'heights', blocks: [
        { type: 'heights', fields: [
          { id: 'crown', keys: ['topMoldOverhang'] },
          { id: 'countertop', keys: ['bandDepths.countertopOverhang'] },
        ] },
        { type: 'group', groupId: 'bases-tops-bands', keys: ['belowRunOverhang'] },
      ] },
      { id: 'cabinets', blocks: [{ type: 'group', groupId: 'runs-ends', keys: ['maxRunOverhang'] }] },
    ],
  },
  {
    query: 'pulls', onlySet: false,
    expected: [{ id: 'pulls', blocks: [{ type: 'group', groupId: 'pulls', keys: [
      'doorPullId', 'doorPullAt', 'doorPullOrientation', 'pullHeight',
      'drawerPullId', 'drawerPullAt', 'drawerPullOrientation',
    ] }] }],
  },
  {
    query: '', onlySet: true, defaultProfile: { crownTop: 100 },
    expected: [
      { id: 'finishes', blocks: [{ type: 'finishGroups' }] },
      { id: 'heights', blocks: [{ type: 'heights', fields: [{ id: 'crown', keys: ['crownTop'] }] }] },
    ],
  },
  {
    query: 'crown', onlySet: true, defaultProfile: { crownTop: 100 },
    expected: [{ id: 'heights', blocks: [{ type: 'heights', fields: [{ id: 'crown', keys: ['crownTop'] }] }] }],
  },
])('matches project sections for "$query" with only changed $onlySet (UI12)', ({ query, onlySet, defaultProfile, expected }) => {
  const values = { defaultProfile, finishGroups: [{ id: 'project:finish1', label: 'A', materialId: 'walnut', finish: 'ELEPHANT' }] };
  const settings = { defaultProfile: { baseKind: 'toe_kick' }, materials: [{ id: 'walnut', name: 'Walnut' }] };
  const sections = matchingSections('project', { query, onlySet, values, settings });
  expect(sections.map(({ id, blocks }) => ({
    id,
    blocks: blocks.map((block) => block.type === 'heights'
      ? { type: block.type, fields: block.fields.map(({ id, rows }) => ({ id, keys: rows.flat().map(({ key }) => key) })) }
      : block),
  }))).toEqual(expected);
});
