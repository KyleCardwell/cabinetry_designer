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
