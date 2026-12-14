import { isPlainObject } from '@reduxjs/toolkit';
import { findLeaf } from './cellTree.js';
import { nextDoorStyleLabel } from './doorStyleEdits.js';
import { findMaterial } from './materials.js';

export const FINISH_GROUP_GRAINS = ['vertical', 'horizontal'];
const GROUP_KEYS = ['id', 'label', 'name', 'materialId', 'sheetMaterialId', 'finish', 'wireBrushed', 'grain', 'edgeband'];
const isId = (value) => typeof value === 'string' && value.trim().length > 0;
const isText = (value, min, max) => typeof value === 'string'
  && value.trim().length >= min && value.length <= max;

export function isFinishGroup(group) {
  return isPlainObject(group)
    && Reflect.ownKeys(group).length === GROUP_KEYS.length
    && GROUP_KEYS.every((key) => Object.hasOwn(group, key))
    && isId(group.id) && isId(group.label)
    && isText(group.name, 1, 40)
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
  const names = new Set();
  for (const group of list) {
    if (!isFinishGroup(group)) return false;
    const name = group.name.trim().toLowerCase();
    if (ids.has(group.id) || labels.has(group.label) || names.has(name)) return false;
    ids.add(group.id);
    labels.add(group.label);
    names.add(name);
  }
  return true;
}

/** Blank or copied group, named and lettered within the target list. */
export function newFinishGroup(list, base, id) {
  const names = new Set(list.map((group) => group.name.trim().toLowerCase()));
  const root = base ? base.name.trim() : 'New group';
  let number = base ? 2 : 1;
  let name;
  do {
    const suffix = number === 1 ? '' : ` ${number}`;
    name = `${root.slice(0, 40 - suffix.length).trimEnd()}${suffix}`;
    number += 1;
  } while (names.has(name.toLowerCase()));
  const group = base ?? {
    materialId: null, sheetMaterialId: null, finish: '', wireBrushed: false, grain: null, edgeband: null,
  };
  // Display copies may be passed by a picker; only stored fields belong in the new group.
  return {
    ...Object.fromEntries(GROUP_KEYS.map((key) => [key, group[key]])),
    id, label: nextDoorStyleLabel(list), name,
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

/** Resolve report items against the stored room, including single-run aggregate parts. */
export function itemFinishGroup(room, settings, item) {
  const runId = item.runId ?? (item.runIds?.length === 1 ? item.runIds[0] : null);
  const run = runId == null ? null : (room.walls ?? [])
    .flatMap((wall) => wall.runs ?? []).find((entry) => entry.id === runId);
  const cabinetId = item.cabinetId ?? (item.kind === 'cabinet' ? item.key : null);
  const leaf = run?.grid && cabinetId != null ? findLeaf(run.grid, cabinetId) : null;
  return resolveFinishGroup(settings, finishGroupLevels({
    room,
    run,
    cabinet: leaf?.kind === 'cabinet' ? leaf : null,
    partEntry: item.kind === 'cabinet' ? null : room.reportParts?.[item.key],
  }));
}

export function finishGroupText(group) {
  return `${group.displayLabel} · ${group.name}`;
}

/** Inherit resolves only the supplied levels above this picker and the eligible defaults. */
export function finishGroupOptions(settings, level, { levels = [] } = {}) {
  const layers = settings?.layerFinishGroups ?? [];
  const defaults = layers.filter((entry) => level === 'project' ? false
    : level === 'phase' ? entry.level === 'project' : true);
  const { group, source } = resolveFinishGroup({ ...settings, layerFinishGroups: defaults }, levels);
  const text = group ? finishGroupText(group) : null;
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
      .map((entry) => ({ id: entry.id, text: finishGroupText(entry) })),
  };
}
