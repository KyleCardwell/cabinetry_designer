import { isPlainObject } from '@reduxjs/toolkit';
import { findLeaf } from './cellTree.js';
import { findMaterial, materialOptions } from './materials.js';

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

export function materialText(material, color) {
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
