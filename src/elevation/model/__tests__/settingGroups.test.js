import { describe, expect, it } from 'vitest';
import { SETTINGS_REGISTRY, allowedAt, registryEntry } from '../settingsRegistry.js';
import { CHOICE_LABELS, SETTING_GROUPS, UNGROUPED_KEYS, choiceOptions, groupsFor } from '../index.js';

const expectedGroups = [
  ['Cabinets & depths', [
    'roundTo', 'minCabinetWidth', 'maxCabinetWidth', 'snapHeightsToDefaults', 'baseDepth',
    'upperDepth', 'tallDepth', 'standardDrawerHeights.european', 'standardDrawerHeights.faceFrame',
    'pairDoorAboveWidth', 'floatingShelfThickness', 'floatingShelfSpacing',
  ]],
  ['Runs & ends', [
    'minRunWidth', 'maxRunOverhang', 'runFlex', 'adjacentRunGap', 'defaultEnds.left', 'defaultEnds.right',
    'autoEndPanelOnFreeEnd', 'sheetThickness', 'bumperThickness',
    'squareLegWidth', 'squareLegDepth',
    'legPanelReveal', 'legPanelTopClearance', 'legPanelBottomClearance', 'legPanelReturnDepth',
    'scribe', 'woodTopCorner',
  ]],
  ['Fillers & corners', [
    'fillerMinWidth', 'fillerWarnWidth', 'defaultInteriorFillerWidth', 'fillerReturnDepth',
    'fillerReturnThickness', 'fillerThickness', 'fillerReturnTongue',
    'teeCover', 'teeThickness', 'blindFillerWidth', 'cornerFillerMinWidth',
    'cornerDoorGap', 'cornerDiagonalReveal', 'cornerDoors',
  ]],
  ['Reveals', [
    'capturedSingleReveal', 'stackedUpperBottom', 'stackedLowerTop', 'woodTopReveal', 'stoneTopReveal',
    'profiledFit.edge', 'profiledFit.pairEdge', 'profiledFit.pairGap', 'profiledFit.sharedGap',
  ]],
  ['Inset face frame', [
    'insetFrame.stile', 'insetFrame.rail', 'insetFrame.midRail', 'insetFrame.mullion',
    'insetFrame.upperDrop', 'insetFrame.thickness', 'frameDoorGap',
  ]],
  ['Bases, tops & bands', [
    'baseCutoutFoot', 'baseCutoutHeight', 'toeKickTopGap',
    'bottomPartHeights.light_trough', 'bottomPartHeights.panel', 'bottomPartHeights.bottom_cap',
    'bottomPartHeights.corbels', 'belowRunOverhang', 'belowRunFlushReveal', 'bandDepths.toeKickSetback',
    'bandDepths.toeKickEndPanelSetback', 'bandDepths.toeKickSideSetback',
    'bandDepths.countertopOverhang', 'bandDepths.crownProjection',
  ]],
  ['Walls', ['wallThickness']],
  ['Openings & soffits', [
    'casingWidth', 'casingThickness', 'casingClearance', 'openingsHaveCasing', 'defaultOpeningMeasureMode',
    'defaultSoffitDepth', 'defaultSoffitMolding', 'doorPanelDefault', 'minOpeningWidth',
    'defaultDoorWidth', 'defaultDoorHeight', 'defaultWindowWidth', 'defaultWindowHeight', 'defaultWindowSillZ',
  ]],
  ['Pulls', [
    'doorPullId', 'doorPullAt', 'doorPullOrientation', 'pullHeight',
    'drawerPullId', 'drawerPullAt', 'drawerPullOrientation',
  ]],
  ['Drawer boxes', [
    'drawerSlideId', 'drawerBoxHeights.from', 'drawerBoxHeights.to', 'drawerBoxHeights.thenFrom',
    'drawerBoxHeights.max', 'drawerBoxHeights.step', 'drawerBoxHeights.warnAbove',
    'drawerBoxAdjustment', 'rolloutHeight', 'rolloutSpacer', 'prefinishedMapleExtra',
    'drawerBoxOrder.sideMaterial', 'drawerBoxOrder.sideThickness', 'drawerBoxOrder.bottomMaterial',
    'drawerBoxOrder.topEdge', 'drawerBoxOrder.bottomPlacement', 'drawerBoxOrder.assembly',
    'drawerBoxOrder.comments',
  ]],
  ['Shelves', [
    'shelfSpacing', 'shelfWidthClearance', 'zoneGap', 'shelfSetback', 'glassShelfThickness',
    'shelfNosingHeight', 'shelfNosingThickness', 'foldedNosingExtra',
    'shoeShelfAngle', 'shoeShelfClear',
  ]],
  ['Reports', [
    'report.companyName', 'report.companyAddress', 'report.companyCity', 'report.companyState',
    'report.companyZip', 'report.companyPhone', 'report.companyFax', 'report.companyCell',
    'report.companyEmail', 'report.companyContact', 'report.doorFormNote',
    'report.jobNumber', 'report.wood', 'report.finish', 'report.boxMaterial',
    'report.wireBrushed', 'report.edgebandAlert',
  ]],
  ['Shipping', [
    'report.shipTo', 'report.shipContact', 'report.shipCell', 'report.shipAddress', 'report.shipCity',
    'report.shipState', 'report.shipZip', 'report.residentialDelivery', 'report.liftGate', 'report.willCall',
  ]],
  ['Alpha cabinet order', [
    'report.alphaEuroName', 'report.alphaFaceFrameName',
    'alphaApron.height', 'alphaApron.shortHeight', 'alphaApron.shortBoxUnder', 'alphaApron.dropOverlap',
  ]],
];

describe('setting groups and choice labels (DB2)', () => {
  it('partitions every registry key exactly once with 44 ungrouped keys (DT7)', () => {
    const keys = [...SETTING_GROUPS.flatMap((group) => group.keys), ...UNGROUPED_KEYS];
    expect(keys.toSorted()).toEqual(SETTINGS_REGISTRY.map(({ key }) => key).toSorted());
    expect(new Set(keys).size).toBe(keys.length);
    expect(UNGROUPED_KEYS).toHaveLength(44);
    expect(UNGROUPED_KEYS).toEqual(SETTINGS_REGISTRY.map(({ key }) => key)
      .filter((key) => /^(defaultProfile|faceReveals|defaultStyle)\./.test(key)));
  });

  it('groups 155 team keys in order with one scribe setting (RP3, AO1)', () => {
    const groups = groupsFor('team');
    expect(groups.map(({ label, keys }) => [label, keys])).toEqual(expectedGroups.map(([label, keys]) => [label, keys.filter((key) => allowedAt(key, 'team'))]));
    expect(groups.flatMap(({ keys }) => keys)).not.toContain('report.jobNumber');
    expect(groups.map(({ keys }) => keys.length)).toEqual([12, 17, 14, 9, 7, 14, 1, 14, 7, 18, 10, 16, 10, 6]);
    expect(groups.flatMap(({ keys }) => keys)).toHaveLength(155);
    expect(new Set(groups.map(({ id }) => id)).size).toBe(14);
    for (const { id } of groups) expect(id).toEqual(expect.any(String));
  });

  it('filters room groups to 125 allowed keys; shipping stops at project (RP3, AO1)', () => {
    const groups = groupsFor('room');
    const keys = groups.flatMap((group) => group.keys);
    expect(groups.map((group) => group.keys.length)).toEqual([11, 17, 14, 9, 7, 14, 1, 7, 7, 18, 10, 6, 4]);
    expect(keys).toHaveLength(125);
    expect(groups.map(({ label, keys }) => [label, keys])).toEqual(expectedGroups
      .map(([label, groupKeys]) => [label, groupKeys.filter((key) => allowedAt(key, 'room'))])
      .filter(([, groupKeys]) => groupKeys.length));
    expect(groups.map(({ id }) => id)).toEqual(SETTING_GROUPS.map(({ id }) => id).filter((id) => id !== 'shipping'));
    expect(groupsFor('project').map(({ id }) => id)).toContain('shipping');
    for (const key of keys) {
      expect(registryEntry(key).lowest).not.toBe('team');
      expect(registryEntry(key).managedBy).toBeUndefined();
    }
    groups[0].keys.pop();
    expect(SETTING_GROUPS.map(({ label, keys }) => [label, keys])).toEqual(expectedGroups);
    expect(groupsFor('unknown')).toEqual([]);
  });

  it('labels opening measurement choices in registry order', () => {
    expect(choiceOptions('woodTopCorner')).toEqual([
      { value: 'miter', label: 'Miter' }, { value: 'butt', label: 'Butt' },
    ]);
    expect(choiceOptions('defaultOpeningMeasureMode')).toEqual([
      { value: 'jamb', label: 'Jamb' }, { value: 'casing', label: 'Outside casing' },
    ]);
  });

  it('offers boolean On and Off choices', () => {
    expect(choiceOptions('openingsHaveCasing')).toEqual([
      { value: true, label: 'On' }, { value: false, label: 'Off' },
    ]);
  });

  it('labels default ends in registry order', () => {
    expect(choiceOptions('defaultEnds.left')).toEqual([
      { value: 'filler', label: 'Filler' }, { value: 'end_panel', label: 'End panel' },
      { value: 'none', label: 'None' },
    ]);
    expect(choiceOptions('defaultEnds.right')).toEqual(choiceOptions('defaultEnds.left'));
  });

  it('provides the remaining choice labels and falls back for unlabeled values', () => {
    expect(CHOICE_LABELS).toEqual({
      filler: 'Filler', end_panel: 'End panel', none: 'None', crown: 'Crown', topMold: 'Top mold',
      jamb: 'Jamb', casing: 'Outside casing', toe_kick: 'Toe kick', furniture_base: 'Furniture base',
      auto: 'Auto', 'top-corner': 'Top corner', 'bottom-corner': 'Bottom corner', height: 'Tall pull height',
      center: 'Centered', 'top-rail': 'On top rail', 'bottom-rail': 'On bottom rail',
      vertical: 'Vertical', horizontal: 'Horizontal', miter: 'Miter', butt: 'Butt',
    });
    expect(choiceOptions('defaultSoffitMolding')).toEqual([
      { value: 'crown', label: 'Crown' }, { value: 'topMold', label: 'Top mold' },
      { value: 'none', label: 'None' },
    ]);
    expect(choiceOptions('defaultProfile.baseKind')).toEqual([
      { value: 'toe_kick', label: 'Toe kick' }, { value: 'furniture_base', label: 'Furniture base' },
    ]);
    expect(choiceOptions('defaultStyle.cabinetStyleId')).toEqual([
      { value: 13, label: '13' }, { value: 14, label: '14' }, { value: 15, label: '15' },
    ]);
    expect(choiceOptions('baseDepth')).toEqual([]);
    expect(choiceOptions('unknown')).toEqual([]);
  });
});
