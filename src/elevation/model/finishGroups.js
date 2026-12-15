import { isPlainObject } from '@reduxjs/toolkit';
import { findLeaf } from './cellTree.js';
import { nextDoorStyleLabel } from './doorStyleEdits.js';
import { findMaterial, isMelamine, materialName } from './materials.js';

export const FINISH_GROUP_GRAINS = ['vertical', 'horizontal'];
const GROUP_KEYS = ['id', 'label', 'materialId', 'sheetMaterialId', 'finish', 'wireBrushed', 'grain', 'edgeband'];
const isId = (value) => typeof value === 'string' && value.trim().length > 0;
const isText = (value, min, max) => typeof value === 'string'
  && value.trim().length >= min && value.length <= max;

export function isFinishGroup(group) {
  return isPlainObject(group)
    && Reflect.ownKeys(group).length === GROUP_KEYS.length
    && GROUP_KEYS.every((key) => Object.hasOwn(group, key))
    && isId(group.id) && isId(group.label)
    && (group.materialId === null || isId(group.materialId))
    && (group.sheetMaterialId === null || isId(group.sheetMaterialId))
    && isText(group.finish, 0, 60)
    && typeof group.wireBrushed === 'boolean'
    && (group.grain === null || FINISH_GROUP_GRAINS.includes(group.grain))
    && (group.edgeband === null || isText(group.edgeband, 1, 40));
}

export function isFinishGroupList(list) {
  if (!Array.isArray(list)) return false;
  const ids = new Set();
  const labels = new Set();
  for (const group of list) {
    if (!isFinishGroup(group)) return false;
    if (ids.has(group.id) || labels.has(group.label)) return false;
    ids.add(group.id);
    labels.add(group.label);
  }
  return true;
}

/** Blank or copied group with a fresh id and the next letter in the target list. */
export function newFinishGroup(list, base, id) {
  const group = base ?? {
    materialId: null, sheetMaterialId: null, finish: '', wireBrushed: false, grain: null, edgeband: null,
  };
  // Display copies may be passed by a picker; only stored fields belong in the new group.
  return {
    ...Object.fromEntries(GROUP_KEYS.map((key) => [key, group[key]])),
    id, label: nextDoorStyleLabel(list),
  };
}

export function cleanLayerFinishGroups(values) {
  if (!isPlainObject(values)) return {};
  return {
    ...(isFinishGroupList(values.finishGroups) ? { finishGroups: values.finishGroups } : {}),
    ...(isId(values.finishGroupId) ? { finishGroupId: values.finishGroupId } : {}),
  };
}

/** Layer lists are already display copies, ordered nearest first. */
export function allFinishGroups(settings) {
  return (settings?.layerFinishGroups ?? []).flatMap(({ node }) => node.finishGroups ?? []);
}

export function finishGroupLevels({ room, run, cabinet, partEntry }) {
  return [
    { level: 'part', node: partEntry },
    { level: 'cabinet', node: cabinet },
    { level: 'run', node: run },
    { level: 'room', node: room },
  ].filter(({ node }) => node != null);
}

export function resolveFinishGroup(settings, levels = []) {
  const groups = allFinishGroups(settings);
  const warnings = [];
  let group = null;
  let source = null;
  for (const { level, node } of [...levels, ...(settings?.layerFinishGroups ?? [])]) {
    const id = node.finishGroupId;
    if (id == null) continue;
    const candidate = groups.find((entry) => entry.id === id);
    if (!candidate) {
      warnings.push({ code: 'finish-group-unknown', level, id });
      continue;
    }
    group = candidate;
    source = { level };
    break;
  }
  if (!group) {
    warnings.push({ code: 'finish-group-missing' });
    return { group, material: null, sheetMaterial: null, source, warnings };
  }
  const missing = new Set();
  const materialFor = (id) => {
    const material = findMaterial(settings?.materials, id);
    if (id != null && !material && !missing.has(id)) {
      warnings.push({ code: 'finish-group-material-missing', groupId: group.id, id });
      missing.add(id);
    }
    return material;
  };
  const material = materialFor(group.materialId);
  const sheetMaterial = materialFor(group.sheetMaterialId ?? group.materialId);
  return { group, material, sheetMaterial, source, warnings };
}

/** Resolve report items; shared bases and tops follow their runs when the groups agree. */
export function itemFinishGroup(room, settings, item) {
  const runs = (room.walls ?? []).flatMap((wall) => wall.runs ?? []);
  let run = runs.find((entry) => entry.id === item.runId) ?? null;
  if (item.kind === 'molding' && item.finishGroupId != null) {
    run = { finishGroupId: item.finishGroupId };
  }
  if (item.runId == null && item.runIds?.length) {
    const members = item.runIds.map((id) => runs.find((entry) => entry.id === id) ?? null);
    const ids = members.map((run) => resolveFinishGroup(settings,
      finishGroupLevels({ room, run })).group?.id ?? null);
    if (ids.every((id) => id === ids[0])) [run] = members;
  }
  const cabinetId = item.cabinetId ?? (item.kind === 'cabinet' ? item.key : null);
  const leaf = run?.grid && cabinetId != null ? findLeaf(run.grid, cabinetId) : null;
  return resolveFinishGroup(settings, finishGroupLevels({
    room,
    run,
    cabinet: leaf?.kind === 'cabinet' ? leaf : null,
    partEntry: item.kind === 'cabinet' ? null : room.reportParts?.[item.key],
  }));
}

/** Report Wood text for the group's face, sheets, or both. */
export function finishGroupWood(resolved, { form = 'all', grain = true } = {}) {
  const { group, material, sheetMaterial } = resolved ?? {};
  if (!group || !material) return '';
  const selected = form === 'sheet' ? sheetMaterial : material;
  if (!selected) return '';
  let name = materialName(selected, selected.id === material.id ? group.finish.trim() : null);
  if (form === 'all' && sheetMaterial && sheetMaterial.id !== material.id) {
    name += ` (${sheetMaterial.name} SHEETS)`;
  }
  return [name, grain && group.grain && `${group.grain} GRAIN`, group.wireBrushed && 'WIRE BRUSHED']
    .filter(Boolean).join(' - ').toUpperCase();
}

export function finishGroupFinish(resolved) {
  return !resolved?.group || isMelamine(resolved.material) ? '' : resolved.group.finish.trim().toUpperCase();
}

export function finishGroupText(group, materials) {
  const material = findMaterial(materials, group.materialId);
  const finish = group.finish.trim();
  return [
    group.displayLabel,
    material ? materialName(material, finish) : 'No material',
    !isMelamine(material) && finish,
  ].filter(Boolean).join(' · ');
}

/** Inherit resolves only the supplied levels above this picker and the eligible defaults. */
export function finishGroupOptions(settings, level, { levels = [] } = {}) {
  const layers = settings?.layerFinishGroups ?? [];
  const defaults = layers.filter((entry) => level === 'project' ? false
    : level === 'phase' ? entry.level === 'project' : true);
  const { group, source } = resolveFinishGroup({ ...settings, layerFinishGroups: defaults }, levels);
  const text = group ? finishGroupText(group, settings.materials) : null;
  let inherit;
  if (level === 'project') inherit = 'None';
  else if (level === 'phase') inherit = text ? `Project default (${text})` : 'None';
  else if (level === 'room') inherit = text
    ? `${source.level === 'phase' ? 'Phase' : 'Project'} default (${text})` : 'None set';
  else inherit = `Inherit (${text ?? 'none'})`;
  return {
    inherit: { id: group?.id ?? null, text: inherit },
    options: ['project', 'phase'].flatMap((entryLevel) => layers
      .filter((entry) => entry.level === entryLevel && (level !== 'project' || entryLevel === 'project'))
      .flatMap(({ node }) => node.finishGroups ?? []))
      .map((entry) => ({ id: entry.id, text: finishGroupText(entry, settings.materials) })),
  };
}
