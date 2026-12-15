import { isPlainObject } from '@reduxjs/toolkit';
import { findLeaf } from './cellTree.js';
import { allFinishGroups, finishGroupLevels, finishGroupText, resolveFinishGroup } from './finishGroups.js';
import { findMaterial, materialOptions } from './materials.js';
import { nodeAt } from './split/treeEdits.js';

export const INTERIOR_MATERIAL_KINDS = ['box', 'finished', 'material'];

export function isInteriorMaterial(value) {
  if (!isPlainObject(value) || !INTERIOR_MATERIAL_KINDS.includes(value.kind)) return false;
  if (value.kind === 'material') {
    const pick = { ...value };
    delete pick.kind;
    return isBoxMaterialPick(pick);
  }
  const keys = value.kind === 'finished' ? ['kind', 'finishGroupId'] : ['kind'];
  return Reflect.ownKeys(value).every((key) => keys.includes(key))
    && (!Object.hasOwn(value, 'finishGroupId') || (typeof value.finishGroupId === 'string'
      && value.finishGroupId.trim().length > 0));
}

export function isBoxMaterialPick(value) {
  return isPlainObject(value)
    && Reflect.ownKeys(value).every((key) => ['materialId', 'color'].includes(key))
    && typeof value.materialId === 'string' && value.materialId.trim().length > 0
    && (!Object.hasOwn(value, 'color') || (typeof value.color === 'string'
      && value.color === value.color.trim() && value.color.length >= 1 && value.color.length <= 60));
}

export function cleanLayerBoxMaterial(values) {
  return isPlainObject(values) && isBoxMaterialPick(values.boxMaterial)
    ? { boxMaterial: values.boxMaterial } : {};
}

export function isMelamine(material) {
  return material?.sheetKind === 'melamine';
}

export function boxMaterialLevels({ room, cabinet }) {
  return [{ level: 'cabinet', node: cabinet }, { level: 'room', node: room }]
    .filter(({ node }) => node != null);
}

export function resolveBoxMaterial(settings, levels = []) {
  const warnings = [];
  for (const { level, node } of [...levels, ...(settings?.layerBoxMaterials ?? [])]) {
    const pick = node.boxMaterial;
    if (pick == null) continue;
    const material = findMaterial(settings?.materials, pick.materialId);
    if (!material) {
      warnings.push({ code: 'box-material-unknown', level, id: pick.materialId });
      continue;
    }
    return { material, color: isMelamine(material) ? pick.color ?? null : null, source: { level }, warnings };
  }
  warnings.push({ code: 'box-material-missing' });
  return { material: null, color: null, source: null, warnings };
}

export function roomBoxMaterial(room, settings) {
  return resolveBoxMaterial(settings, boxMaterialLevels({ room }));
}

export function cabinetBoxMaterial(room, settings, cabinetId) {
  for (const wall of room?.walls ?? []) {
    for (const run of wall.runs ?? []) {
      const leaf = run.grid ? findLeaf(run.grid, cabinetId) : null;
      if (leaf?.kind === 'cabinet') {
        return resolveBoxMaterial(settings, boxMaterialLevels({ room, cabinet: leaf }));
      }
    }
  }
  return roomBoxMaterial(room, settings);
}

export function materialName(material, color) {
  if (!material) return '';
  return isMelamine(material) && color ? `${color} Melamine` : material.name;
}

/** Report text: capitals; an MDF sheet (e.g. the Paint Grade row) prints as MDF (Kyle 2026-12-15, MT4.1). */
export function materialText(material, color) {
  if (material?.sheetKind === 'mdf') return 'MDF';
  return materialName(material, color).toUpperCase();
}

export function boxBanding(material) {
  return material?.edgeband ? material.edgeband.toUpperCase() : "Alpha's Choice";
}

/** Inherit resolves only the supplied levels above this picker and the eligible defaults. */
export function boxMaterialOptions(settings, level, { levels = [] } = {}) {
  const defaults = (settings?.layerBoxMaterials ?? []).filter((entry) => level === 'project' ? false
    : level === 'phase' ? entry.level === 'project' : true);
  const { material, color, source } = resolveBoxMaterial({ ...settings, layerBoxMaterials: defaults }, levels);
  const text = material ? materialName(material, color) : null;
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
  const pick = sectionPick ?? cabinet?.interiorMaterial ?? { kind: 'box' };
  const source = sectionPick ? 'section' : cabinet?.interiorMaterial ? 'cabinet' : null;
  const { kind } = pick;
  if (kind === 'box') {
    const { material, color, warnings } = cabinetBoxMaterial(room, settings, cabinet?.id);
    return { kind, material, color, group: null, source, warnings };
  }
  const warnings = [];
  if (kind === 'material') {
    const material = findMaterial(settings?.materials, pick.materialId);
    if (!material) warnings.push({ code: 'interior-material-missing', id: pick.materialId });
    return { kind, material, color: isMelamine(material) ? pick.color ?? null : null,
      group: null, source, warnings };
  }
  let group = null;
  if (pick.finishGroupId !== undefined) {
    group = allFinishGroups(settings).find((entry) => entry.id === pick.finishGroupId) ?? null;
    if (!group) warnings.push({ code: 'interior-finish-group-unknown', id: pick.finishGroupId });
  }
  if (!group) {
    const resolved = resolveFinishGroup(settings, finishGroupLevels({ room, run, cabinet }));
    group = resolved.group;
    warnings.push(...resolved.warnings.filter(({ code }) => code !== 'finish-group-material-missing'));
  }
  const id = group ? group.sheetMaterialId ?? group.materialId : null;
  const material = findMaterial(settings?.materials, id);
  if (group && !material) warnings.push({ code: 'finish-group-material-missing', groupId: group.id, id });
  return { kind, material, color: isMelamine(material) ? group.finish || null : null,
    group, source, warnings };
}

export function interiorMaterialKey({ kind, material, color, group }) {
  return JSON.stringify([kind, material?.id ?? null, color ?? null, group?.id ?? null]);
}

export function interiorMaterialOptions(settings, { room, run, cabinet, sectionPath = null } = {}) {
  const box = cabinetBoxMaterial(room, settings, cabinet?.id);
  const { group } = resolveFinishGroup(settings, finishGroupLevels({ room, run, cabinet }));
  let text = `Box material (${materialName(box.material, box.color) || 'none'})`;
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
      { value: { kind: 'finished' }, text: `Finished (${group?.name ?? 'none'})` },
      ...groups.map((entry) => ({ value: { kind: 'finished', finishGroupId: entry.id },
        text: `Finished · ${finishGroupText(entry)}` })),
      // A whole cabinet in another material is a Boxes pick; only sections list materials (MT4.1).
      ...(sectionPath === null ? [] : materials.map((entry) => ({
        value: { kind: 'material', materialId: entry.id }, text: entry.name }))),
    ],
  };
}
