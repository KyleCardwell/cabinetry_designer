import { cabinetBoxMaterial, roomBoxMaterial } from '../elevation/model/boxMaterials.js';
import { withBuildCache } from '../elevation/model/buildCache.js';
import { finishGroupLevels, itemFinishGroup, resolveFinishGroup } from '../elevation/model/finishGroups.js';
import { partNumbers } from '../elevation/model/partNumbers.js';

/** Shared download warnings, independent of the reports selected. */
export function finishWarnings(room, settings) {
  return withBuildCache(() => {
    const warnings = [];
    const add = (code, message) => warnings.push({ code, message });
    const { parts } = partNumbers(room, settings);
    const numbered = [...parts].sort((a, b) => a.number - b.number);
    const resolved = numbered.map((part) => ({ part, finish: itemFinishGroup(room, settings, part) }));
    const missing = resolved.filter(({ finish }) => !finish.group).map(({ part }) => part.number);
    const own = resolveFinishGroup(settings, finishGroupLevels({ room }));
    if (parts.length ? missing.length === parts.length : !own.group) {
      add('finish-group-missing', 'No finish group picked for this room; Wood and Finish print blank.');
    } else if (missing.length) {
      add('finish-group-missing', `No finish group for parts ${missing.join(', ')}; their Wood and Finish print blank.`);
    }
    const finishes = parts.length ? resolved.map(({ finish }) => finish) : [own];
    const groups = new Map();
    for (const finish of finishes) {
      if (finish.group && (!finish.material || finish.warnings.some(({ code }) => code === 'finish-group-material-missing'))) {
        groups.set(finish.group.id, finish.group);
      }
    }
    for (const group of groups.values()) {
      add('finish-group-material-missing', `${group.displayLabel ?? group.label} has no material; its Wood prints blank.`);
    }
    const removedAt = (finish, levels) => finish.warnings.some(({ code, level }) => code === 'finish-group-unknown' && levels.includes(level));
    for (const level of ['project', 'phase']) {
      const affected = finishes.filter((finish) => removedAt(finish, [level]));
      if (!affected.length) continue;
      const next = affected.some(({ source }) => source?.level === 'project')
        ? "using the project's" : `pick one in ${level === 'phase' ? 'Phase' : 'Project'} settings`;
      add('finish-group-unknown', `The ${level}'s default finish group was removed; ${next}.`);
    }
    if (finishes.some((finish) => removedAt(finish, ['room']))) {
      add('finish-group-unknown', "The room's picked finish group was removed; using the next one up.");
    }
    const removed = resolved.filter(({ finish }) => removedAt(finish, ['run', 'cabinet', 'part']))
      .map(({ part }) => part.number);
    if (removed.length) {
      add('finish-group-unknown', `Parts ${removed.join(', ')}: a picked finish group was removed; using the next one up.`);
    }
    const roomBox = roomBoxMaterial(room, settings);
    const removedBox = ({ warnings }) => warnings.some(({ code }) => ['box-material-unknown', 'box-finish-group-unknown'].includes(code));
    if (removedBox(roomBox)) {
      add('box-material-unknown', "The room's picked box material was removed; using the next one up.");
    }
    for (const part of numbered.filter(({ kind }) => kind === 'cabinet')) {
      const box = cabinetBoxMaterial(room, settings, part.key);
      if (box.warnings.some(({ code, level }) => level === 'cabinet'
        && ['box-material-unknown', 'box-finish-group-unknown'].includes(code))) {
        add('box-material-unknown', `Cab ${part.number}: its picked box material was removed; using the room's.`);
      }
    }
    if (!roomBox.material) add('box-material-missing', 'No box material picked for this room.');
    return warnings;
  }, room);
}
