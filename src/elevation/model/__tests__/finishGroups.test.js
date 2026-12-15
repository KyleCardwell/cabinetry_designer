import { expect, it } from 'vitest';
import { auto, room, run, wall } from '../../../test/builders.js';
import { isRoom } from '../../store/documentValidation.js';
import { DEFAULT_SETTINGS } from '../constants.js';
import { effectiveSettings } from '../effectiveSettings.js';
import {
  allFinishGroups, cleanLayerFinishGroups, finishGroupFinish, finishGroupLevels, finishGroupOptions, finishGroupText, finishGroupWood,
  isFinishGroup, isFinishGroupList, itemFinishGroup, newFinishGroup, resolveFinishGroup,
} from '../finishGroups.js';
import { BUILT_IN_MATERIALS } from '../materials.js';
import { cleanOverrides } from '../settingsResolve.js';

const P = { ...newFinishGroup([], null, 'P1'), materialId: 'mat-walnut', finish: 'Natural' };
const B = newFinishGroup([P], null, 'P2');
const H = { ...newFinishGroup([], null, 'H1'), materialId: 'mat-textured-melamine', finish: 'Egger Nebraska Oak' };
const project = { id: 'project', values: { finishGroups: [P], finishGroupId: P.id } };
const phase = { id: 'phase', values: { finishGroups: [H], finishGroupId: H.id } };

it.each([
  { name: 'walnut', group: P, wood: ['WALNUT'], finish: 'NATURAL' },
  { name: 'grain and wire brushing', group: { ...P, grain: 'vertical', wireBrushed: true },
    options: [{}, { grain: false }],
    wood: ['WALNUT - VERTICAL GRAIN - WIRE BRUSHED', 'WALNUT - WIRE BRUSHED'], finish: 'NATURAL' },
  { name: 'paint grade', group: { ...P, materialId: 'mat-paint-grade', finish: 'SW Alabaster' },
    wood: ['PAINT GRADE'], finish: 'SW ALABASTER' },
  { name: 'melamine face color', group: H, wood: ['EGGER NEBRASKA OAK MELAMINE'], finish: '' },
  { name: 'separate sheet material', group: { ...P, materialId: 'mat-white-oak', sheetMaterialId: 'mat-walnut' },
    options: [{}, { form: 'solid' }, { form: 'sheet' }],
    wood: ['WHITE OAK (WALNUT SHEETS)', 'WHITE OAK', 'WALNUT'], finish: 'NATURAL' },
  { name: 'melamine sheet beside a wood face', group: { ...P, materialId: 'mat-white-oak', sheetMaterialId: 'mat-black-melamine' },
    options: [{ form: 'sheet' }], wood: ['BLACK MELAMINE'], finish: 'NATURAL' },
  { name: 'no group', group: null, wood: [''], finish: '' },
])('formats report Wood and Finish for $name (MT6)', ({ group, options = [{}], wood, finish }) => {
  const settings = { materials: BUILT_IN_MATERIALS,
    layerFinishGroups: group ? [{ level: 'project', node: { finishGroups: [group], finishGroupId: group.id } }] : [] };
  const resolved = resolveFinishGroup(settings);
  expect(options.map((option) => finishGroupWood(resolved, option))).toEqual(wood);
  expect(finishGroupFinish(resolved)).toBe(finish);
});

it('uses the agreed run group for shared tops and bases with part picks first (MT6)', () => {
  const paint = { ...H, label: 'C', materialId: 'mat-paint-grade', finish: 'SW Alabaster' };
  const document = room({ finishGroupId: paint.id, walls: [wall({ runs: [
    run({ id: 'r1', finishGroupId: P.id }), run({ id: 'r2', finishGroupId: P.id }), run({ id: 'r3' }),
  ] })], reportParts: { picked: { finishGroupId: B.id } } });
  const settings = effectiveSettings({ settings: DEFAULT_SETTINGS, layers: {
    project: { ...project, values: { ...project.values, finishGroups: [P, B, paint] } },
  } }, document);
  for (const kind of ['wood_top', 'furniture_base']) {
    for (const [runIds, key, id, level] of [
      [['r1', 'r2'], 'shared', P.id, 'run'],
      [['r1', 'r3'], 'shared', paint.id, 'room'],
      [['r1', 'r2'], 'picked', B.id, 'part'],
      [['r1', 'r3'], 'picked', B.id, 'part'],
    ]) {
      expect(itemFinishGroup(document, settings, { kind, key, runIds }))
        .toMatchObject({ group: { id }, source: { level } });
    }
  }
});

it.each([
  { name: 'project default', layers: { project }, picks: {}, id: 'P1', label: 'Proj A',
    source: 'project', text: 'Proj A · Walnut · Natural' },
  { name: 'phase default', layers: { project, phase }, picks: {}, id: 'H1', label: 'Phase A',
    source: 'phase', text: 'Phase A · Egger Nebraska Oak Melamine' },
  { name: 'part pick', layers: { project, phase }, picks: {
    room: room({ finishGroupId: 'P1' }), run: run({ finishGroupId: 'H1' }),
    cabinet: { ...auto('cab'), finishGroupId: 'P1' }, partEntry: { finishGroupId: 'H1' },
  }, id: 'H1', label: 'Phase A', source: 'part' },
  { name: 'cabinet pick without a material', layers: { project: { ...project,
    values: { ...project.values, finishGroups: [P, B] } }, phase }, picks: {
    room: room({ finishGroupId: 'P1' }), run: run({ finishGroupId: 'H1' }),
    cabinet: { ...auto('cab'), finishGroupId: 'P2' },
  }, id: 'P2', label: 'Proj B', source: 'cabinet', text: 'Proj B · No material' },
  { name: 'run pick', layers: { project, phase }, picks: {
    room: room({ finishGroupId: 'P1' }), run: run({ finishGroupId: 'H1' }),
  }, id: 'H1', label: 'Phase A', source: 'run' },
  { name: 'unknown room pick', layers: { project, phase }, picks: { room: room({ finishGroupId: 'gone' }) },
    id: 'H1', label: 'Phase A', source: 'phase',
    warnings: [{ code: 'finish-group-unknown', level: 'room', id: 'gone' }] },
  { name: 'no picks', layers: {}, picks: {}, id: null, warnings: [{ code: 'finish-group-missing' }] },
])('resolves $name and displays its label, material and finish (MT4.2)', ({ layers, picks, id, label, source, text, warnings = [] }) => {
  const parts = { settings: { ...DEFAULT_SETTINGS, materials: BUILT_IN_MATERIALS }, layers };
  const settings = effectiveSettings(parts, picks.room);
  expect(effectiveSettings(parts, picks.room).layerFinishGroups).toBe(settings.layerFinishGroups);
  const result = resolveFinishGroup(settings, finishGroupLevels(picks));
  expect(result.group?.id ?? null).toBe(id);
  expect(result.group?.displayLabel).toBe(label);
  expect(result.source).toEqual(source ? { level: source } : null);
  expect(result.warnings).toEqual(warnings);
  expect(result.material?.id ?? null).toBe(result.group?.materialId ?? null);
  expect(result.sheetMaterial).toBe(result.material);
  if (text) expect(finishGroupText(result.group, settings.materials)).toBe(text);
  expect(settings).not.toHaveProperty('finishGroups');
  expect(settings).not.toHaveProperty('finishGroupId');
  expect(allFinishGroups(settings).map((group) => group.id)).toEqual([
    ...(layers.phase ? ['H1'] : []), ...(layers.project?.values.finishGroups.map(({ id }) => id) ?? []),
  ]);
  const options = finishGroupOptions(settings, 'room');
  expect(options.options.map((entry) => entry.id)).toEqual([
    ...(layers.project?.values.finishGroups.map(({ id }) => id) ?? []), ...(layers.phase ? ['H1'] : []),
  ]);
  expect(options.inherit.text).toBe(layers.phase ? 'Phase default (Phase A · Egger Nebraska Oak Melamine)'
    : layers.project ? 'Project default (Proj A · Walnut · Natural)' : 'None set');
  expect(finishGroupOptions(settings, 'project').inherit.text).toBe('None');
  expect(finishGroupOptions(settings, 'project').options.map(({ id }) => id))
    .toEqual(layers.project?.values.finishGroups.map(({ id }) => id) ?? []);
  expect(finishGroupOptions(settings, 'phase').inherit.text)
    .toBe(layers.project ? 'Project default (Proj A · Walnut · Natural)' : 'None');
  for (const level of ['run', 'cabinet', 'part']) {
    expect(finishGroupOptions(settings, level, { levels: finishGroupLevels(picks) }).inherit.text)
      .toBe(id ? `Inherit (${finishGroupText(result.group, settings.materials)})` : 'Inherit (none)');
  }
});

it('resolves sheet material fallback and warns once per missing material id (MT3)', () => {
  for (const [materialId, sheetMaterialId, materialName, sheetName] of [
    ['mat-walnut', null, 'Walnut', 'Walnut'],
    ['mat-walnut', 'mat-white-oak', 'Walnut', 'White Oak'],
    ['nope', null, null, null],
  ]) {
    const group = { ...H, materialId, sheetMaterialId };
    const settings = effectiveSettings({ settings: { ...DEFAULT_SETTINGS, materials: BUILT_IN_MATERIALS },
      layers: { phase: { ...phase, values: { finishGroups: [group], finishGroupId: H.id } } } }, room());
    const result = resolveFinishGroup(settings, []);
    expect(result.material?.name ?? null).toBe(materialName);
    expect(result.sheetMaterial?.name ?? null).toBe(sheetName);
    expect(result.warnings).toEqual(materialId === 'nope'
      ? [{ code: 'finish-group-material-missing', groupId: H.id, id: 'nope' }] : []);
  }
});

it('uses report item ownership for part, cabinet and single-run group picks (MT3)', () => {
  const document = room({ finishGroupId: P.id, walls: [wall({ runs: [run({ id: 'r1', finishGroupId: H.id,
    items: [{ ...auto('cab'), finishGroupId: P.id }],
  })] })], reportParts: { cab: { finishGroupId: H.id }, shelf: { finishGroupId: H.id } } });
  const settings = effectiveSettings({ settings: DEFAULT_SETTINGS, layers: { project, phase } }, document);
  for (const [item, id, source] of [
    [{ key: 'molding:toeKick', kind: 'molding' }, P.id, 'room'],
    [{ kind: 'furniture_base', runIds: ['r1'] }, H.id, 'run'],
    [{ kind: 'wood_top', runIds: ['r1'] }, H.id, 'run'],
    [{ kind: 'furniture_base', runIds: ['r1', 'r2'] }, P.id, 'room'],
    [{ key: 'cab', kind: 'cabinet', runId: 'r1' }, P.id, 'cabinet'],
    [{ key: 'shelf', kind: 'shelf', cabinetId: 'cab', runId: 'r1' }, H.id, 'part'],
    [{ key: 'other', kind: 'shelf', cabinetId: 'cab', runId: 'r1' }, P.id, 'cabinet'],
  ]) {
    expect(itemFinishGroup(document, settings, item)).toMatchObject({ group: { id }, source: { level: source } });
  }
});

it('allows identical groups, rejects names and keeps picks at supported levels (MT4.2)', () => {
  const values = { finishGroups: [H], finishGroupId: H.id, roundTo: 1 };
  for (const level of ['project', 'phase']) expect(cleanOverrides(values, level)).toEqual(values);
  for (const level of ['team', 'room', 'run', 'cabinet', 'part']) {
    expect(cleanOverrides(values, level)).not.toHaveProperty('finishGroups');
    expect(cleanOverrides(values, level)).not.toHaveProperty('finishGroupId');
  }
  expect(cleanOverrides(values, 'room')).toEqual({ roundTo: 1 });
  expect(isFinishGroupList([H, { ...H, id: 'H2', label: 'B' }])).toBe(true);
  expect(isFinishGroupList([{ ...H, name: 'Walnut' }])).toBe(false);
  for (const duplicate of [{ ...P, id: H.id }, { ...P, label: H.label }]) {
    expect(isFinishGroupList([H, duplicate])).toBe(false);
  }
  for (const changes of [{ name: 'Walnut' }, { finish: 'a'.repeat(61) }, { grain: 'diagonal' },
    { materialId: 12 }, { sheetMaterialId: '' }, { wireBrushed: null }, { edgeband: '' }, { extra: true }]) {
    expect(isFinishGroup({ ...H, ...changes })).toBe(false);
  }
  const incomplete = { ...H };
  delete incomplete.grain;
  expect(isFinishGroup(incomplete)).toBe(false);
  expect(cleanLayerFinishGroups({ finishGroups: [incomplete], finishGroupId: '' })).toEqual({});
  expect(isFinishGroup({ ...H, materialId: 'deleted-material' })).toBe(true);
  const blank = newFinishGroup([], null, 'new');
  expect(blank).toEqual({ id: 'new', label: 'A', materialId: null,
    sheetMaterialId: null, finish: '', wireBrushed: false, grain: null, edgeband: null });
  const second = newFinishGroup([blank], null, 'new2');
  expect(second).toMatchObject({ label: 'B' });
  expect(newFinishGroup([blank, second], null, 'new3')).toMatchObject({ label: 'C' });
  const copy = newFinishGroup([H], { ...H, displayLabel: 'Phase A' }, 'copy');
  expect(copy).toEqual({ ...H, id: 'copy', label: 'B' });
  expect(newFinishGroup([H, copy], H, 'copy3')).toEqual({ ...H, id: 'copy3', label: 'C' });
  const document = room({ finishGroupId: P.id, wallOrder: ['wall-1'],
    walls: [wall({ runs: [run({ finishGroupId: H.id, items: [{ ...auto('cab'), finishGroupId: P.id }] })] })],
    reportParts: { shelf: { finishGroupId: H.id } } });
  expect(isRoom(document)).toBe(true);
  for (const id of ['', 12, null]) {
    expect(isRoom({ ...document, finishGroupId: id })).toBe(false);
    const invalidRun = structuredClone(document);
    invalidRun.walls[0].runs[0].finishGroupId = id;
    expect(isRoom(invalidRun)).toBe(false);
    const invalidCabinet = structuredClone(document);
    invalidCabinet.walls[0].runs[0].grid.cells[0].node.finishGroupId = id;
    expect(isRoom(invalidCabinet)).toBe(false);
    expect(isRoom({ ...document, reportParts: { shelf: { finishGroupId: id } } })).toBe(false);
  }
});
