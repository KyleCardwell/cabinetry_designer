import { expect, it } from 'vitest';
import { auto, room, run, wall } from '../../../test/builders.js';
import { isRoom } from '../../store/documentValidation.js';
import {
  boxBanding, boxMaterialLevels, boxPickOptions, boxPickText, cabinetBoxMaterial, cleanLayerBoxMaterial,
  isBoxMaterialPick, isMelamine, materialName, materialText, roomBoxMaterial,
  finishSuffix, roomFinish, resolveSectionMaterial, sameBox,
} from '../boxMaterials.js';
import { DEFAULT_SETTINGS } from '../constants.js';
import { effectiveSettings } from '../effectiveSettings.js';
import { BUILT_IN_MATERIALS, findMaterial } from '../materials.js';
import { cleanOverrides } from '../settingsResolve.js';
import { newFinishGroup } from '../finishGroups.js';
import { isInteriorNode, setSectionInteriorMaterial, splitSection } from '../interiorTree.js';

const W = { materialId: 'mat-white-melamine' };
const B = { materialId: 'mat-black-melamine' };
const M = { materialId: 'mat-prefinished-maple' };
const T = { materialId: 'mat-textured-melamine', finish: 'Egger Nebraska Oak' };
const project = { id: 'project', values: { boxMaterial: W } };
const phase = { id: 'phase', values: { boxMaterial: B } };
const catalogSettings = { ...DEFAULT_SETTINGS, materials: BUILT_IN_MATERIALS };
const P1 = { ...newFinishGroup([], null, 'P1'),
  materialId: 'mat-paint-grade', finish: 'SW Alabaster' };
const H1 = { ...newFinishGroup([], null, 'H1'), materialId: 'mat-walnut', finish: 'Natural' };
const P2 = { ...newFinishGroup([P1], null, 'P2'),
  materialId: 'mat-textured-melamine', finish: 'Egger Nebraska Oak' };
const interiorLayers = {
  project: { values: { finishGroups: [P1, P2], finishGroupId: 'P1', boxMaterial: W } }, phase: { values: { finishGroups: [H1] } },
};

it.each([
  { name: 'project default', layers: { project }, expected: 'White Melamine', source: 'project' },
  { name: 'phase default', layers: { project, phase }, expected: 'Black Melamine', source: 'phase' },
  { name: 'cabinet pick', layers: { project, phase }, roomPick: M, cabinetPick: W,
    expected: 'White Melamine', source: 'cabinet' },
  { name: 'unknown room pick', layers: { project }, roomPick: { materialId: 'nope' },
    expected: 'White Melamine', source: 'project',
    warnings: [{ code: 'box-material-unknown', level: 'room', id: 'nope' }] },
  { name: 'no picks', layers: {}, expected: null, source: null,
    warnings: [{ code: 'box-material-missing' }] },
])('resolves $name through the box material chain (MT4)', ({
  layers, roomPick, cabinetPick, expected, source, warnings = [],
}) => {
  const cabinet = { ...auto('cab'), ...(cabinetPick ? { boxMaterial: cabinetPick } : {}) };
  const document = room({ ...(roomPick ? { boxMaterial: roomPick } : {}), wallOrder: ['wall-1'],
    walls: [wall({ runs: [run({ items: [cabinet] })] })] });
  const parts = { settings: catalogSettings, layers };
  const settings = effectiveSettings(parts, document);
  expect(settings.layerBoxMaterials).toEqual([
    ...(layers.phase ? [{ level: 'phase', node: { boxMaterial: B } }] : []),
    ...(layers.project ? [{ level: 'project', node: { boxMaterial: W } }] : []),
  ]);
  expect(effectiveSettings(parts, document).layerBoxMaterials).toBe(settings.layerBoxMaterials);
  expect(settings).not.toHaveProperty('boxMaterial');
  expect(boxMaterialLevels({ room: document, cabinet })).toEqual([
    { level: 'cabinet', node: cabinet }, { level: 'room', node: document },
  ]);
  expect(boxMaterialLevels({})).toEqual([]);
  const result = cabinetBoxMaterial(document, settings, 'cab');
  expect(result.material?.name ?? null).toBe(expected);
  expect(result.source).toEqual(source ? { level: source } : null);
  expect(result.finish).toBeNull();
  expect(result.warnings).toEqual(warnings);
  const roomResult = roomBoxMaterial(document, settings);
  if (cabinetPick) expect(roomResult).toMatchObject({
    material: { name: 'Prefinished Maple Ply' }, source: { level: 'room' }, finish: null, warnings: [],
  });
  else expect(roomResult).toEqual(result);
  expect(cabinetBoxMaterial(document, settings, 'missing')).toEqual(roomResult);
});

it('validates box picks and keeps layer picks only at project and phase levels (MT4)', () => {
  const values = { boxMaterial: W, roundTo: 1 };
  for (const level of ['project', 'phase']) expect(cleanOverrides(values, level)).toEqual(values);
  expect(cleanOverrides(values, 'room')).toEqual({ roundTo: 1 });
  expect(cleanLayerBoxMaterial(values)).toEqual({ boxMaterial: W });
  const document = room({ boxMaterial: T, wallOrder: ['wall-1'],
    walls: [wall({ runs: [run({ items: [{ ...auto('cab'), boxMaterial: W }] })] })] });
  expect(isRoom(document)).toBe(true);
  for (const pick of [W, T, { finishGroupId: 'P1' }, { materialId: 'deleted-material' }, { ...T, finish: 'a'.repeat(60) }]) {
    expect(isBoxMaterialPick(pick)).toBe(true);
    expect(isRoom({ ...document, boxMaterial: pick })).toBe(true);
  }
  for (const pick of [null, [], {}, { materialId: '' }, { materialId: ' ' }, { materialId: 12 },
    { ...W, extra: true }, { ...T, finish: '' }, { ...T, finish: ' padded ' },
    { ...T, finish: 'a'.repeat(61) }, { ...T, finish: 12 }, { ...T, finish: undefined }]) {
    expect(isBoxMaterialPick(pick)).toBe(false);
    expect(cleanLayerBoxMaterial({ boxMaterial: pick })).toEqual({});
    expect(isRoom({ ...document, boxMaterial: pick })).toBe(false);
    const invalidCabinet = structuredClone(document);
    invalidCabinet.walls[0].runs[0].grid.cells[0].node.boxMaterial = pick;
    expect(isRoom(invalidCabinet)).toBe(false);
  }
  expect(effectiveSettings({ settings: catalogSettings, layers: { project: { values: {} } } }, document)
    .layerBoxMaterials).toEqual([{ level: 'project', node: {} }]);
});

it('formats box material names and banding for reports (MT4)', () => {
  for (const [id, text, banding] of [
    [B.materialId, 'BLACK MELAMINE', 'BLACK'],
    [W.materialId, 'WHITE MELAMINE', "Alpha's Choice"],
    ['mat-paint-grade', 'MDF', "Alpha's Choice"],
    [null, '', "Alpha's Choice"],
  ]) {
    const material = findMaterial(BUILT_IN_MATERIALS, id);
    expect(materialText(material)).toBe(text);
    expect(boxBanding(material)).toBe(banding);
  }
});

it('offers finish groups before eligible materials with inherited box text (MT4.2)', () => {
  const document = room({ boxMaterial: { materialId: 'mat-walnut' } });
  const settings = effectiveSettings({ settings: catalogSettings, layers: interiorLayers }, document);
  const options = boxPickOptions(settings, 'cabinet', { room: document });
  expect(options.inherit).toEqual({ value: null, text: 'Inherit (Walnut · SW Alabaster)' });
  expect(options.options).toEqual([
    { value: { finishGroupId: 'P1' }, text: 'Proj A · Paint Grade · SW Alabaster' },
    { value: { finishGroupId: 'P2' }, text: 'Proj B · Egger Nebraska Oak Melamine' },
    { value: { finishGroupId: 'H1' }, text: 'Phase A · Walnut · Natural' },
    ...['Black Melamine', 'Prefinished Maple Ply', 'Textured Melamine', 'White Melamine']
      .map((text, index) => ({ value: { materialId: [B, M, T, W][index].materialId }, text })),
  ]);
  expect(boxPickOptions(settings, 'project').inherit).toEqual({ value: null, text: 'None' });
  expect(boxPickOptions(settings, 'project').options.filter(({ value }) => value.finishGroupId)
    .map(({ value }) => value.finishGroupId)).toEqual(['P1', 'P2']);
  expect(boxPickOptions(settings, 'cabinet', { levels: boxMaterialLevels({ room: document }), room: document }))
    .toEqual(options);
  expect(boxPickOptions(settings, 'phase').inherit.text).toBe('Project default (White Melamine)');
  expect(boxPickOptions(settings, 'room').inherit.text).toBe('Project default (White Melamine)');
  const phaseSettings = { ...settings, layerBoxMaterials: [
    { level: 'phase', node: { boxMaterial: { finishGroupId: 'H1' } } }, ...settings.layerBoxMaterials,
  ] };
  expect(boxPickOptions(phaseSettings, 'room', { room: document }).inherit.text)
    .toBe('Phase default (Walnut · Natural)');
  expect(boxPickOptions(settings, 'section', { room: document, cabinet: auto('cab') }).inherit.text)
    .toBe('Cabinet boxes (Walnut · SW Alabaster)');
  for (const [level, text] of [['project', 'None'], ['phase', 'None'], ['room', 'None set'],
    ['cabinet', 'Inherit (none)'], ['section', 'Cabinet boxes (none)']]) {
    expect(boxPickOptions({}, level)).toEqual({ inherit: { value: null, text }, options: [] });
  }
});

it('formats finishes and compares resolved boxes after trimming and folding case (MT4.2)', () => {
  const walnut = findMaterial(BUILT_IN_MATERIALS, 'mat-walnut');
  const melamine = findMaterial(BUILT_IN_MATERIALS, T.materialId);
  expect(boxPickText({ material: walnut, finish: 'Natural' })).toBe('Walnut · Natural');
  expect(boxPickText({ material: melamine, finish: T.finish })).toBe('Egger Nebraska Oak Melamine');
  expect(boxPickText({ material: null, finish: null })).toBe('');
  expect(materialName(melamine, T.finish)).toBe('Egger Nebraska Oak Melamine');
  expect(isMelamine(melamine)).toBe(true);
  expect(isMelamine(walnut)).toBe(false);
  expect(isMelamine(null)).toBe(false);
  expect(finishSuffix(' Natural ', walnut, ' SW Alabaster ')).toBe(' - Natural');
  expect(finishSuffix(' Natural ', walnut, ' natural ')).toBe('');
  expect(finishSuffix(T.finish, melamine, null)).toBe('');
  expect(finishSuffix(null, walnut, 'Natural')).toBe('');
  expect(sameBox({ material: walnut, finish: ' Natural ' }, { material: walnut, finish: 'natural' })).toBe(true);
  expect(sameBox({ material: walnut, finish: null }, { material: walnut, finish: '' })).toBe(true);
  expect(sameBox({ material: walnut, finish: 'Natural' }, { material: walnut, finish: 'Ebony' })).toBe(false);
  expect(sameBox({ material: walnut, finish: null }, { material: melamine, finish: null })).toBe(false);
});

it.each([
  { name: 'room finish group', roomPick: { finishGroupId: 'P1' }, material: 'Paint Grade',
    finish: 'SW Alabaster', groupId: 'P1' },
  { name: 'room finish on unfinished walnut', roomPick: { materialId: 'mat-walnut' }, material: 'Walnut',
    finish: 'SW Alabaster' },
  { name: 'cabinet finish override', cabinetPick: { materialId: 'mat-white-oak', finish: 'Ebony' },
    material: 'White Oak', finish: 'Ebony' },
  { name: 'prefinished material ignores a stored finish', cabinetPick: { ...M, finish: 'x' },
    material: 'Prefinished Maple Ply', finish: null },
  { name: 'melamine finish group', cabinetPick: { finishGroupId: 'P2' }, material: 'Textured Melamine',
    finish: 'Egger Nebraska Oak', groupId: 'P2', text: 'EGGER NEBRASKA OAK MELAMINE' },
  { name: 'unknown group skips upward', roomPick: { finishGroupId: 'gone' }, material: 'White Melamine',
    finish: null, warnings: [{ code: 'box-finish-group-unknown', level: 'room', id: 'gone' }], source: 'project' },
  { name: 'melamine room has no room finish', roomGroup: 'P2', roomFinishOnly: true },
  { name: 'exclusive box pick shapes', invalidShapes: [
    { ...W, finishGroupId: 'P1' }, { kind: 'box' }, { ...W, finish: '' },
  ] },
  { name: 'section group or inherited cabinet box', sectionPicks: true },
])('resolves $name (MT4.2)', ({
  roomPick, cabinetPick, roomGroup, roomFinishOnly, invalidShapes, sectionPicks,
  material, finish, groupId = null, text, warnings = [], source,
}) => {
  if (invalidShapes) {
    for (const value of invalidShapes) expect(isBoxMaterialPick(value)).toBe(false);
    return;
  }
  let cabinet = { ...auto('cab'), boxMaterial: cabinetPick ?? W };
  if (sectionPicks) cabinet = { ...cabinet, interior: setSectionInteriorMaterial(
    splitSection({}, 'r', 'vertical', 2), 'r.0', { finishGroupId: 'H1' },
  ) };
  const document = room({ ...(roomPick ? { boxMaterial: roomPick } : {}),
    ...(roomGroup ? { finishGroupId: roomGroup } : {}),
    wallOrder: ['wall-1'], walls: [wall({ runs: [run({ items: [cabinet] })] })] });
  const settings = effectiveSettings({ settings: catalogSettings, layers: interiorLayers }, document);
  if (roomFinishOnly) {
    expect(roomFinish(document, settings)).toBeNull();
    return;
  }
  expect(roomFinish(document, settings)).toBe('SW Alabaster');
  if (sectionPicks) {
    expect(resolveSectionMaterial(document, settings, { cabinet, sectionPath: 'r.0' })).toMatchObject({
      material: { name: 'Walnut' }, finish: 'Natural', group: { id: 'H1' }, source: 'section', warnings: [],
    });
    expect(resolveSectionMaterial(document, settings, { cabinet, sectionPath: 'r.1' })).toMatchObject({
      material: { name: 'White Melamine' }, finish: null, group: null, source: 'cabinet', warnings: [],
    });
    expect(boxPickOptions(settings, 'cabinet', { room: document, cabinet, sectionPath: 'r.0' }).inherit.text)
      .toBe('Cabinet boxes (White Melamine)');
    return;
  }
  const result = cabinetPick ? cabinetBoxMaterial(document, settings, 'cab') : roomBoxMaterial(document, settings);
  expect(result).toEqual({ material: expect.objectContaining({ name: material }), finish,
    group: groupId ? expect.objectContaining({ id: groupId }) : null,
    source: { level: source ?? (cabinetPick ? 'cabinet' : 'room') }, warnings });
  if (text) expect(materialText(result.material, result.finish)).toBe(text);
});

it('validates section box picks and rejects cabinet interior fields (MT4.2)', () => {
  const document = room({ wallOrder: ['wall-1'], walls: [wall({ runs: [run({ items: [auto('cab')] })] })] });
  for (const value of [W, T, { finishGroupId: 'gone' }, { materialId: 'gone', finish: 'Natural' }]) {
    expect(isBoxMaterialPick(value)).toBe(true);
    const copy = structuredClone(document);
    copy.walls[0].runs[0].grid.cells[0].node.interior = { interiorMaterial: value };
    expect(isRoom(copy)).toBe(true);
    expect(isInteriorNode({ interiorMaterial: value })).toBe(true);
    copy.walls[0].runs[0].grid.cells[0].node.interiorMaterial = value;
    expect(isRoom(copy)).toBe(false);
  }
  for (const value of [{ kind: 'box' }, { kind: 'finished' }, { kind: 'material', ...W },
    { finishGroupId: '' }, { finishGroupId: 'gone', finish: 'Natural' }, { ...W, color: 'White' }, null, {}]) {
    expect(isBoxMaterialPick(value)).toBe(false);
    expect(isInteriorNode({ interiorMaterial: value })).toBe(false);
  }
});

it('sets and clears section box picks only on leaves (MT4.2)', () => {
  const tree = splitSection({}, 'r', 'vertical', 2);
  const value = { finishGroupId: 'H1' };
  expect(setSectionInteriorMaterial(tree, 'r', value)).toBe(tree);
  expect(isInteriorNode({ ...tree, interiorMaterial: value })).toBe(false);
  const picked = setSectionInteriorMaterial(tree, 'r.0', value);
  expect(picked.children[0].interiorMaterial).toEqual(value);
  expect(isInteriorNode(picked)).toBe(true);
  expect(setSectionInteriorMaterial(picked, 'r.0', null)).toEqual(tree);
});

it('takes a melamine finish only from its own material pick (MT4.2)', () => {
  for (const [pick, expected] of [[T, T.finish], [{ materialId: T.materialId }, null]]) {
    const document = room({ boxMaterial: pick });
    const settings = effectiveSettings({ settings: catalogSettings, layers: interiorLayers }, document);
    expect(roomBoxMaterial(document, settings)).toMatchObject({ finish: expected, group: null });
  }
});

it.each([
  { sheetMaterialId: 'mat-prefinished-maple', finish: 'SW Alabaster' },
  { sheetMaterialId: 'mat-textured-melamine', finish: null },
])('resolves room finishes from the group sheet material (MT4.2)', ({ sheetMaterialId, finish }) => {
  const document = room();
  const settings = effectiveSettings({ settings: catalogSettings, layers: { project: { values: {
    finishGroups: [{ ...P1, sheetMaterialId }], finishGroupId: 'P1', boxMaterial: { finishGroupId: 'P1' },
  } } } }, document);
  expect(roomFinish(document, settings)).toBe(finish);
  expect(roomBoxMaterial(document, settings)).toMatchObject({ material: { id: sheetMaterialId },
    finish: 'SW Alabaster', group: { id: 'P1' } });
});

it('resolves explicit section picks without inheriting other box levels (MT4.2)', () => {
  const cabinet = { ...auto('cab'), boxMaterial: W, interior: { interiorMaterial: { materialId: 'mat-walnut' } } };
  const document = room({ walls: [wall({ runs: [run({ items: [cabinet] })] })] });
  const settings = effectiveSettings({ settings: catalogSettings, layers: interiorLayers }, document);
  expect(resolveSectionMaterial(document, settings, { cabinet, sectionPath: 'r' })).toMatchObject({
    material: { name: 'Walnut' }, finish: 'SW Alabaster', source: 'section',
  });
  const missing = { ...cabinet, interior: { interiorMaterial: { finishGroupId: 'gone' } } };
  expect(resolveSectionMaterial(document, settings, { cabinet: missing, sectionPath: 'r' })).toEqual({
    material: null, finish: null, group: null, source: null,
    warnings: [{ code: 'box-finish-group-unknown', level: 'section', id: 'gone' }, { code: 'box-material-missing' }],
  });
});
