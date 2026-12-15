import { isPlainObject } from '@reduxjs/toolkit';
import { findLeaf } from './cellTree.js';
import { allFinishGroups, finishGroupLevels, finishGroupText, resolveFinishGroup } from './finishGroups.js';
import { findMaterial, isMelamine, materialName, materialOptions } from './materials.js';
import { nodeAt } from './split/treeEdits.js';

export { isMelamine, materialName } from './materials.js';

const isId = (value) => typeof value === 'string' && value.trim().length > 0;
const normalizedFinish = (finish) => (finish ?? '').trim().toLowerCase();

/** A whole pick is either a linked finish group or a material with an optional finish. */
export function isBoxMaterialPick(value) {
  if (!isPlainObject(value)) return false;
  if (Object.hasOwn(value, 'finishGroupId')) {
    return Reflect.ownKeys(value).length === 1 && isId(value.finishGroupId);
  }
  return Reflect.ownKeys(value).every((key) => ['materialId', 'finish'].includes(key))
    && isId(value.materialId)
    && (!Object.hasOwn(value, 'finish') || (typeof value.finish === 'string'
      && value.finish === value.finish.trim() && value.finish.length >= 1 && value.finish.length <= 60));
}

export function cleanLayerBoxMaterial(values) {
  return isPlainObject(values) && isBoxMaterialPick(values.boxMaterial)
    ? { boxMaterial: values.boxMaterial } : {};
}

export function boxMaterialLevels({ room, cabinet }) {
  return [{ level: 'cabinet', node: cabinet }, { level: 'room', node: room }]
    .filter(({ node }) => node != null);
}

export function roomFinish(room, settings) {
  const { group, sheetMaterial } = resolveFinishGroup(settings, finishGroupLevels({ room }));
  return isMelamine(sheetMaterial) ? null : group?.finish?.trim() || null;
}

export function resolveBoxMaterial(settings, levels = [], room) {
  const warnings = [];
  const groups = allFinishGroups(settings);
  for (const { level, node } of [...levels, ...(settings?.layerBoxMaterials ?? [])]) {
    const pick = node.boxMaterial;
    if (pick == null) continue;
    if (Object.hasOwn(pick, 'finishGroupId')) {
      const group = groups.find((entry) => entry.id === pick.finishGroupId);
      if (!group) {
        warnings.push({ code: 'box-finish-group-unknown', level, id: pick.finishGroupId });
        continue;
      }
      const id = group.sheetMaterialId ?? group.materialId;
      const material = findMaterial(settings?.materials, id);
      if (!material) warnings.push({ code: 'finish-group-material-missing', groupId: group.id, id });
      return { material, finish: group.finish?.trim() || null, group, source: { level }, warnings };
    }
    const material = findMaterial(settings?.materials, pick.materialId);
    if (!material) {
      warnings.push({ code: 'box-material-unknown', level, id: pick.materialId });
      continue;
    }
    const finish = isMelamine(material) || material.needsFinish ? pick.finish?.trim() || null : null;
    return { material, finish: finish ?? (material.needsFinish && !isMelamine(material)
      ? roomFinish(room, settings) : null), group: null, source: { level }, warnings };
  }
  warnings.push({ code: 'box-material-missing' });
  return { material: null, finish: null, group: null, source: null, warnings };
}

export function roomBoxMaterial(room, settings) {
  return resolveBoxMaterial(settings, boxMaterialLevels({ room }), room);
}

export function cabinetBoxMaterial(room, settings, cabinetId) {
  for (const wall of room?.walls ?? []) {
    for (const run of wall.runs ?? []) {
      const leaf = run.grid ? findLeaf(run.grid, cabinetId) : null;
      if (leaf?.kind === 'cabinet') {
        return resolveBoxMaterial(settings, boxMaterialLevels({ room, cabinet: leaf }), room);
      }
    }
  }
  return roomBoxMaterial(room, settings);
}

/** Report text: capitals; an MDF sheet prints as MDF. */
export function materialText(material, finish) {
  if (material?.sheetKind === 'mdf') return 'MDF';
  return materialName(material, finish).toUpperCase();
}

export function finishSuffix(finish, material, inheritedFinish) {
  return finish?.trim() && !isMelamine(material)
    && normalizedFinish(finish) !== normalizedFinish(inheritedFinish) ? ` - ${finish.trim()}` : '';
}

export function boxPickText({ material, finish }) {
  return [materialName(material, finish), !isMelamine(material) && finish].filter(Boolean).join(' · ');
}

export function boxBanding(material) {
  return material?.edgeband ? material.edgeband.toUpperCase() : "Alpha's Choice";
}

/** Only a leaf section can override its cabinet's box. */
export function resolveSectionMaterial(room, settings, { cabinet, sectionPath } = {}) {
  const section = sectionPath == null ? null : nodeAt(cabinet?.interior ?? {}, sectionPath, 'r');
  const pick = section?.children ? null : section?.interiorMaterial;
  const result = pick == null
    ? resolveBoxMaterial(settings, boxMaterialLevels({ room, cabinet }), room)
    : resolveBoxMaterial({ ...settings, layerBoxMaterials: [] }, [
      { level: 'section', node: { boxMaterial: pick } },
    ], room);
  return { ...result, source: pick == null ? 'cabinet' : result.source ? 'section' : null };
}

export function sameBox(a, b) {
  return (a.material?.id ?? null) === (b.material?.id ?? null)
    && normalizedFinish(a.finish) === normalizedFinish(b.finish);
}

/** Inherit resolves only the supplied levels above this picker and eligible defaults. */
export function boxPickOptions(settings, level, { levels, room, cabinet, sectionPath } = {}) {
  const defaults = (settings?.layerBoxMaterials ?? []).filter((entry) => level === 'project' ? false
    : level === 'phase' ? entry.level === 'project' : true);
  const inheritedLevels = levels ?? (level === 'cabinet' ? boxMaterialLevels({ room }) : []);
  const result = level === 'section' || sectionPath != null
    ? resolveSectionMaterial(room, settings, { cabinet })
    : resolveBoxMaterial({ ...settings, layerBoxMaterials: defaults }, inheritedLevels, room);
  const text = result.material ? boxPickText(result) : null;
  let inherit;
  if (level === 'section' || sectionPath != null) inherit = `Cabinet boxes (${text ?? 'none'})`;
  else if (level === 'project') inherit = 'None';
  else if (level === 'phase') inherit = text ? `Project default (${text})` : 'None';
  else if (level === 'room') inherit = text
    ? `${result.source.level === 'phase' ? 'Phase' : 'Project'} default (${text})` : 'None set';
  else inherit = `Inherit (${text ?? 'none'})`;
  const groups = ['project', 'phase'].flatMap((groupLevel) => (settings?.layerFinishGroups ?? [])
    .filter((entry) => entry.level === groupLevel && (level !== 'project' || groupLevel === 'project'))
    .flatMap(({ node }) => node.finishGroups ?? []));
  return {
    inherit: { value: null, text: inherit },
    options: [
      ...groups.map((group) => ({ value: { finishGroupId: group.id },
        text: finishGroupText(group, settings.materials) })),
      ...materialOptions(settings?.materials, 'box').map(({ id, name }) => ({ value: { materialId: id }, text: name })),
    ],
  };
}

// Transitional adapters for store/report/UI callers; removed in step e.
export const INTERIOR_MATERIAL_KINDS = ['box', 'finished', 'material'];

function interiorBoxPick(value) {
  if (value.kind === 'box') return null;
  if (value.kind === 'finished') return { finishGroupId: value.finishGroupId };
  const { color, ...pick } = value;
  delete pick.kind;
  return { ...pick, ...(color !== undefined ? { finish: color } : {}) };
}

export function isInteriorMaterial(value) {
  if (!isPlainObject(value) || !INTERIOR_MATERIAL_KINDS.includes(value.kind)) return false;
  if (value.kind === 'material') return isBoxMaterialPick(interiorBoxPick(value));
  const keys = value.kind === 'finished' ? ['kind', 'finishGroupId'] : ['kind'];
  return Reflect.ownKeys(value).every((key) => keys.includes(key))
    && (!Object.hasOwn(value, 'finishGroupId') || isId(value.finishGroupId));
}

/** Inherit resolves only the supplied levels above this picker and the eligible defaults. */
export function boxMaterialOptions(settings, level, { levels = [] } = {}) {
  const defaults = (settings?.layerBoxMaterials ?? []).filter((entry) => level === 'project' ? false
    : level === 'phase' ? entry.level === 'project' : true);
  const { material, finish, source } = resolveBoxMaterial({ ...settings, layerBoxMaterials: defaults }, levels);
  const text = material ? materialName(material, finish) : null;
  let inherit;
  if (level === 'project') inherit = 'None';
  else if (level === 'phase') inherit = text ? `Project default (${text})` : 'None';
  else if (level === 'room') inherit = text
    ? `${source.level === 'phase' ? 'Phase' : 'Project'} default (${text})` : 'None set';
  else inherit = `Inherit (${text ?? 'none'})`;
  return {
    inherit: { id: material?.id ?? null, text: inherit },
    options: materialOptions(settings?.materials, 'box').map(({ id, name }) => ({ id, text: name })),
  };
}

export function resolveInteriorMaterial(room, settings, { run, cabinet, sectionPath = null } = {}) {
  const section = sectionPath === null ? null : nodeAt(cabinet?.interior ?? {}, sectionPath, 'r');
  const sectionPick = section?.children ? null : section?.interiorMaterial;
  const value = sectionPick ?? cabinet?.interiorMaterial ?? { kind: 'box' };
  const kind = value.kind ?? 'material';
  const source = sectionPick ? 'section' : cabinet?.interiorMaterial ? 'cabinet' : null;
  const warnings = [];
  let pick = value.kind ? interiorBoxPick(value) : value;
  if (kind === 'finished' && !allFinishGroups(settings).some((group) => group.id === pick.finishGroupId)) {
    if (pick.finishGroupId !== undefined) {
      warnings.push({ code: 'interior-finish-group-unknown', id: pick.finishGroupId });
    }
    const resolved = resolveFinishGroup(settings, finishGroupLevels({ room, run, cabinet }));
    warnings.push(...resolved.warnings.filter(({ code }) => code !== 'finish-group-material-missing'));
    pick = resolved.group ? { finishGroupId: resolved.group.id } : null;
  }
  const resolved = kind === 'box' ? cabinetBoxMaterial(room, settings, cabinet?.id)
    : pick ? resolveBoxMaterial({ ...settings, layerBoxMaterials: [] }, [
      { level: source ?? 'cabinet', node: { boxMaterial: pick } },
    ], room) : { material: null, finish: null, group: null, warnings: [] };
  warnings.push(...resolved.warnings.flatMap((warning) => {
    if (kind !== 'box' && warning.code === 'box-material-missing') return [];
    if (kind !== 'box' && warning.code === 'box-material-unknown') {
      return [{ code: 'interior-material-missing', id: warning.id }];
    }
    return [warning];
  }));
  return { kind, material: resolved.material, color: isMelamine(resolved.material) ? resolved.finish : null,
    group: resolved.group, source, warnings };
}

export function interiorMaterialKey({ kind, material, color, group }) {
  return JSON.stringify([kind, material?.id ?? null, color ?? null, group?.id ?? null]);
}

export function interiorMaterialOptions(settings, { room, run, cabinet, sectionPath = null } = {}) {
  const box = cabinetBoxMaterial(room, settings, cabinet?.id);
  const { group } = resolveFinishGroup(settings, finishGroupLevels({ room, run, cabinet }));
  let text = `Box material (${materialName(box.material, box.finish) || 'none'})`;
  if (sectionPath !== null) {
    const inherited = resolveInteriorMaterial(room, settings, { run, cabinet });
    const name = materialName(inherited.material, inherited.color) || 'none';
    const kind = inherited.kind === 'box' ? 'Box' : inherited.kind === 'finished' ? 'Finished' : 'Material';
    text = `Cabinet (${kind} · ${name})`;
  }
  const groups = ['project', 'phase'].flatMap((level) => (settings?.layerFinishGroups ?? [])
    .filter((entry) => entry.level === level).flatMap(({ node }) => node.finishGroups ?? []));
  const materials = (settings?.materials ?? []).filter((entry) => entry.uses.box || entry.uses.face)
    .sort((a, b) => a.name.localeCompare(b.name));
  return {
    inherit: { value: null, text },
    options: [
      { value: { kind: 'box' }, text: 'Box material' },
      { value: { kind: 'finished' }, text: `Finished (${group ? finishGroupText(group, settings.materials) : 'none'})` },
      ...groups.map((entry) => ({ value: { kind: 'finished', finishGroupId: entry.id },
        text: `Finished · ${finishGroupText(entry, settings.materials)}` })),
      // A whole cabinet in another material is a Boxes pick; only sections list materials (MT4.1).
      ...(sectionPath === null ? [] : materials.map((entry) => ({
        value: { kind: 'material', materialId: entry.id }, text: entry.name }))),
    ],
  };
}
