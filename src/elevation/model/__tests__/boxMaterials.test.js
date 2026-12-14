import { expect, it } from 'vitest';
import { auto, room, run, wall } from '../../../test/builders.js';
import { isRoom } from '../../store/documentValidation.js';
import {
  boxBanding, boxMaterialLevels, boxMaterialOptions, cabinetBoxMaterial, cleanLayerBoxMaterial,
  isBoxMaterialPick, isMelamine, materialName, materialText, resolveBoxMaterial, roomBoxMaterial,
} from '../boxMaterials.js';
import { DEFAULT_SETTINGS } from '../constants.js';
import { effectiveSettings } from '../effectiveSettings.js';
import { BUILT_IN_MATERIALS, findMaterial } from '../materials.js';
import { cleanOverrides } from '../settingsResolve.js';

const W = { materialId: 'mat-white-melamine' };
const B = { materialId: 'mat-black-melamine' };
const M = { materialId: 'mat-prefinished-maple' };
const T = { materialId: 'mat-textured-melamine', color: 'Egger Nebraska Oak' };
const project = { id: 'project', values: { boxMaterial: W } };
const phase = { id: 'phase', values: { boxMaterial: B } };
const catalogSettings = { ...DEFAULT_SETTINGS, materials: BUILT_IN_MATERIALS };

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
  expect(result.color).toBeNull();
  expect(result.warnings).toEqual(warnings);
  const roomResult = roomBoxMaterial(document, settings);
  if (cabinetPick) expect(roomResult).toMatchObject({
    material: { name: 'Prefinished Maple Ply' }, source: { level: 'room' }, color: null, warnings: [],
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
  for (const pick of [W, T, { materialId: 'deleted-material' }, { ...T, color: 'a'.repeat(60) }]) {
    expect(isBoxMaterialPick(pick)).toBe(true);
  }
  for (const pick of [null, [], {}, { materialId: '' }, { materialId: ' ' }, { materialId: 12 },
    { ...W, extra: true }, { ...T, color: '' }, { ...T, color: ' padded ' },
    { ...T, color: 'a'.repeat(61) }, { ...T, color: 12 }, { ...T, color: undefined }]) {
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
    [null, '', "Alpha's Choice"],
  ]) {
    const material = findMaterial(BUILT_IN_MATERIALS, id);
    expect(materialText(material)).toBe(text);
    expect(boxBanding(material)).toBe(banding);
  }
});

it('offers sorted box materials and inherited picker text (MT4)', () => {
  const settings = effectiveSettings({ settings: catalogSettings, layers: {
    project: { values: { boxMaterial: B } }, phase: { values: { boxMaterial: W } },
  } }, room());
  expect(boxMaterialOptions(settings, 'room')).toEqual({
    inherit: { id: W.materialId, text: 'Phase default (White Melamine)' },
    options: [
      { id: B.materialId, text: 'Black Melamine' },
      { id: M.materialId, text: 'Prefinished Maple Ply' },
      { id: T.materialId, text: 'Textured Melamine' },
      { id: W.materialId, text: 'White Melamine' },
    ],
  });
  expect(boxMaterialOptions(settings, 'project').inherit.text).toBe('None');
  expect(boxMaterialOptions(settings, 'phase').inherit.text).toBe('Project default (Black Melamine)');
  expect(boxMaterialOptions(settings, 'cabinet', {
    levels: boxMaterialLevels({ room: room({ boxMaterial: M }) }),
  }).inherit.text).toBe('Inherit (Prefinished Maple Ply)');
  for (const [level, text] of [['project', 'None'], ['phase', 'None'],
    ['room', 'None set'], ['cabinet', 'Inherit (none)']]) {
    expect(boxMaterialOptions({}, level)).toEqual({ inherit: { id: null, text }, options: [] });
  }
});

it('uses a melamine color only from the nearest whole box pick (MT4)', () => {
  const texturedRoom = room({ boxMaterial: T });
  const textured = roomBoxMaterial(texturedRoom, catalogSettings);
  expect(textured).toMatchObject({ material: { name: 'Textured Melamine' }, color: 'Egger Nebraska Oak' });
  expect(materialText(textured.material, textured.color)).toBe('EGGER NEBRASKA OAK MELAMINE');
  expect(materialName(textured.material, textured.color)).toBe('Egger Nebraska Oak Melamine');
  const white = roomBoxMaterial(room({ boxMaterial: { ...W, color: T.color } }), catalogSettings);
  expect(white).toMatchObject({ material: { name: 'White Melamine' }, color: T.color });
  expect(materialText(white.material, white.color)).toBe('EGGER NEBRASKA OAK MELAMINE');
  const maple = roomBoxMaterial(room({ boxMaterial: { ...M, color: T.color } }), catalogSettings);
  expect(maple).toMatchObject({ material: { name: 'Prefinished Maple Ply' }, color: null });
  expect(materialText(maple.material, maple.color)).toBe('PREFINISHED MAPLE PLY');
  const settings = effectiveSettings({ settings: catalogSettings,
    layers: { project: { values: { boxMaterial: T } } } }, room());
  const cabinet = resolveBoxMaterial(settings, boxMaterialLevels({ cabinet: { ...auto('cab'), boxMaterial: W } }));
  expect(cabinet).toMatchObject({ material: { name: 'White Melamine' }, color: null, source: { level: 'cabinet' } });
  expect(isMelamine(textured.material)).toBe(true);
  expect(isMelamine(maple.material)).toBe(false);
  expect(isMelamine(null)).toBe(false);
});
