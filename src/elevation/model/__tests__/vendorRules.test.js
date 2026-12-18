import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { auto, room, run, wall } from '../../../test/builders.js';
import { DEFAULT_SETTINGS } from '../constants.js';
import { cabinetFaceLevels, resolveDoorStyle } from '../doorStyleResolve.js';
import { DEFAULT_DOOR_STYLE, DOOR_DESIGNS } from '../doorStyles.js';
import { newFinishGroup, resolveFinishGroup } from '../finishGroups.js';
import { BUILT_IN_MATERIALS } from '../materials.js';
import { roomParts } from '../parts.js';
import { FRONT_FORMS, onCabinetOrder, roomVendors, ruleVendor } from '../vendorRules.js';
import { DEFAULT_VENDORS, vendorChoices } from '../vendors.js';

const styles = DOOR_DESIGNS.map((design) => ({ ...DEFAULT_DOOR_STYLE, id: design.id,
  designId: design.id, thickness: design.defaults.thickness }));
const groups = ['textured-melamine', 'walnut', 'white-oak', 'paint-grade'].map((id) => ({
  ...newFinishGroup([], null, id), materialId: `mat-${id}`, grain: 'vertical',
}));
const settings = { ...DEFAULT_SETTINGS, materials: BUILT_IN_MATERIALS,
  sectionProfiles: JSON.parse(readFileSync(new URL('./fixtures/sectionProfiles.json', import.meta.url), 'utf8')).profiles,
  layerFinishGroups: [{ level: 'project', node: { finishGroups: groups } }] };
const columns = ['fronts', 'panels', 'fillers', 'shelves', 'toeKick', 'topMold'];

it.each([
  ['five-piece-square', null, null, ['stillwater', 'shop', 'shop', 'shop', 'shop', 'shop']],
  ['five-piece-square', 'textured-melamine', 'solid', ['stillwater', 'shop', 'shop', 'shop', 'shop', 'shop']],
  ['slab-mdf', 'textured-melamine', 'melamine', ['alpha', 'alpha', 'alpha', 'alpha', 'alpha', 'alpha']],
  ['slab-mdf', 'walnut', 'veneer', ['alpha', 'alpha', 'alpha', 'alpha', 'shop', 'alpha']],
  ['slab-mdf', 'white-oak', 'veneer', ['alpha', 'alpha', 'shop', 'alpha', 'shop', 'shop']],
  ['slab-mdf', 'white-oak', 'veneer', ['alpha', 'alpha', 'alpha', 'alpha', 'shop', 'shop'], 'horizontal'],
  ['slab-mdf', 'paint-grade', 'mdf', ['alpha', 'alpha', 'shop', 'shop', 'shop', 'shop']],
  ['slab', 'walnut', 'solid', ['stillwater', 'shop', 'shop', 'shop', 'shop', 'shop']],
  ['slab', 'textured-melamine', 'melamine', ['alpha', 'alpha', 'alpha', 'alpha', 'alpha', 'alpha']],
  ['slab-mdf', null, null, [null, null, null, null, null, null]],
])('routes %s fronts and parts with %s through the material row (MT5)', (designId, groupId, row, expected, grain = 'vertical') => {
  const design = DOOR_DESIGNS.find(({ id }) => id === designId);
  const resolved = resolveFinishGroup(settings, [{ level: 'room', node: { finishGroupId: groupId } }]);
  const finishGroup = { ...resolved, group: resolved.group && { ...resolved.group, grain } };
  for (const wireBrushed of [false, true]) for (const [index, column] of columns.entries()) {
    const result = ruleVendor(DEFAULT_VENDORS, { column, design,
      finishGroup: { ...finishGroup, group: finishGroup.group && { ...finishGroup.group, wireBrushed } } });
    expect(result).toEqual({ vendor: expected[index] == null ? null
      : expected[index] === 'shop' ? expect.objectContaining({ id: 'shop' })
        : DEFAULT_VENDORS.find(({ id }) => id === expected[index]),
    row: designId === 'five-piece-square' ? 'solid' : row,
    rips: ['toeKick', 'topMold'].includes(column) && expected[index] === 'alpha',
    warning: expected[index] == null ? { code: 'vendor-row-missing' } : null });
  }
  if (groupId === 'paint-grade') {
    expect(ruleVendor(DEFAULT_VENDORS, { column: 'panels', design, finishGroup, nosing: true }).vendor.id).toBe('shop');
  }
});

it('uses each panel style and each run door row for its parts (MT5)', () => {
  const document = room({ doorStyles: styles, doorStyleId: 'slab-mdf', finishGroupId: 'walnut',
    walls: [wall({ runs: [
      run({ id: 'sheet', width: 60, autoCount: false, items: [auto('cab')],
        ends: { left: { type: 'end_panel', styleId: 'five-piece-square' }, right: { type: 'filler', width: 3 } } }),
      run({ id: 'solid', x: 70, width: 60, doorStyleId: 'five-piece-square', autoCount: false, items: [auto('cab2')] }),
    ] })] });
  const vendors = roomVendors(document, settings);
  expect(vendors.part('sheet:left')).toMatchObject({ vendor: { id: 'stillwater' }, row: 'solid' });
  expect(vendors.part('sheet:right')).toMatchObject({ vendor: { id: 'alpha' }, row: 'veneer' });
  expect(vendors.part('solid:left')).toMatchObject({ vendor: { id: 'shop' }, row: 'solid' });

  const painted = room({ doorStyles: styles, doorStyleId: 'slab-mdf', finishGroupId: 'paint-grade',
    walls: [wall({ runs: [run({ autoCount: false, items: [
      { id: 'thick', kind: 'panel', width: 1.5, styleId: 'sheet' }, auto('cab'),
      { id: 'thin', kind: 'panel', width: 0.75, styleId: 'sheet' },
    ] })] })] });
  expect(roomVendors(painted, settings).part('thick')).toMatchObject({ vendor: { id: 'shop' }, row: 'mdf' });
  expect(roomVendors(painted, settings).part('thin')).toMatchObject({ vendor: { id: 'alpha' }, row: 'mdf' });
});

it('applies picks, falls back after removed vendors and reports missing rows and forms (MT5)', () => {
  const document = room({ profile: { topMoldProfileId: 'tm3' },
    walls: [wall({ runs: [run({ top: 'topMold', autoCount: false, items: [auto('cab')] })] })],
    reportParts: { 'run-1:left': { vendorId: 'alpha' }, 'run-1:right': { vendorId: 'gone' },
      'molding:toeKick': { vendorId: 'alpha' }, 'molding:topMold': { vendorId: 'shop' } } });
  const vendors = roomVendors(document, settings);
  expect(vendors.part('run-1:left')).toMatchObject({ vendor: { id: 'alpha' }, source: 'pick',
    byRule: { id: 'shop' }, warnings: [] });
  expect(vendors.part('run-1:right')).toMatchObject({ vendor: { id: 'shop' }, source: 'rule',
    warnings: [{ code: 'vendor-unknown', key: 'run-1:right', id: 'gone' }] });
  expect(vendors.part('molding:toeKick')).toMatchObject({ vendor: { id: 'alpha' }, rips: true });
  expect(vendors.part('molding:topMold')).toMatchObject({ vendor: { id: 'shop' }, rips: false });

  const sheet = { ...document, doorStyles: styles, doorStyleId: 'slab-mdf', reportParts: {} };
  expect(roomVendors(sheet, settings).part('run-1:left')).toMatchObject({ vendor: null,
    warnings: [{ code: 'vendor-row-missing', key: 'run-1:left' }] });
  const noForms = { ...settings, vendors: [] };
  expect(roomVendors(document, noForms).part('cab')).toMatchObject({ vendor: null,
    warnings: [{ code: 'vendor-form-missing', key: 'cab', form: 'cabinetOrder' }] });
});

it('resolves fronts separately from box picks and routes cabinets, ROTs and crown by job (MT5)', () => {
  const cabinet = { ...auto('cab'), purpose: 'trash', doorStyleId: 'five-piece-square',
    face: { direction: 'vertical', children: [
      { type: 'drawer_front', size: 6, styleId: 'slab-mdf' }, { type: 'door', size: null, action: 'pullout' },
    ] } };
  const storedRun = run({ top: 'crown', autoCount: false, items: [cabinet] });
  const storedWall = wall({ runs: [storedRun] });
  const document = room({ profile: { crownProfileId: 'cr45' },
    doorStyles: styles, doorStyleId: 'five-piece-square', finishGroupId: 'walnut',
    walls: [storedWall], reportParts: { cab: { vendorId: 'shop' } } });
  const vendors = roomVendors(document, settings);
  for (const [face, expected] of cabinet.face.children.map((face) => [face, face.type === 'door' ? 'stillwater' : 'alpha'])) {
    const resolved = resolveDoorStyle(document, settings, face.type,
      cabinetFaceLevels(document, storedWall, storedRun, cabinet, face));
    expect(vendors.front('cab', resolved)).toMatchObject({ vendor: { id: expected }, source: 'rule' });
  }
  expect(vendors.part('cab')).toMatchObject({ vendor: { id: 'shop' }, byRule: { id: 'alpha' } });
  expect(vendors.part('cab:rot:r.1')).toMatchObject({ vendor: { id: 'probox' } });
  expect(vendors.part('molding:crown')).toMatchObject({ vendor: { id: 'shop' } });
  for (const [key, expected] of [['cab', ['alpha', 'shop']], ['cab:rot:r.1', ['probox', 'shop']],
    ['run-1:left', ['alpha', 'shop']], ['molding:crown', ['alpha', 'shop']]]) {
    expect(vendorChoices(DEFAULT_VENDORS, vendors.part(key).forms).map(({ id }) => id)).toEqual(expected);
  }
  expect(vendorChoices(DEFAULT_VENDORS, FRONT_FORMS).map(({ id }) => id)).toEqual(['alpha', 'stillwater', 'shop']);
  for (const { key } of roomParts(document, settings)) expect(vendors.part(key)).not.toBeNull();
  const picked = { ...document, reportParts: { cab: { frontVendorId: 'shop' } } };
  expect(roomVendors(picked, settings).part('cab')).toMatchObject({ vendor: { id: 'alpha' } });
  for (const style of styles.slice(0, 2)) {
    expect(roomVendors(picked, settings).front('cab', { style })).toMatchObject({ vendor: { id: 'shop' }, source: 'pick' });
  }
  const frozen = Object.freeze(document);
  expect(roomVendors(frozen, settings)).toBe(roomVendors(frozen, settings));
});


it('routes walnut slab parts and fronts to the cabinet order assignment (AO6)', () => {
  const vendors = [{ id: 'X', name: 'X', forms: ['cabinetOrder'] },
    { id: 'old', name: 'Old', forms: ['doorCheckIn'] }];
  const finishGroup = resolveFinishGroup(settings, [{ level: 'room', node: { finishGroupId: 'walnut' } }]);
  const design = DOOR_DESIGNS.find(({ id }) => id === 'slab-mdf');
  for (const column of ['fillers', 'panels', 'fronts', 'shelves', 'topMold']) {
    const resolved = ruleVendor(vendors, { column, design, finishGroup });
    expect(resolved.vendor.id).toBe('X');
    expect(onCabinetOrder(resolved, vendors)).toBe(true);
  }
  for (const resolved of [null, { vendor: null }, { vendor: { id: 'old' } }]) {
    expect(onCabinetOrder(resolved, vendors)).toBe(false);
  }
  expect(onCabinetOrder({ vendor: { id: 'X' } }, [])).toBe(false);
});
