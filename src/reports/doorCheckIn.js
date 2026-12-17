import { withBuildCache } from '../elevation/model/buildCache.js';
import { finishGroupFinish, finishGroupWood } from '../elevation/model/finishGroups.js';
import { doorLines } from '../elevation/model/items/doorLines.js';
import { formatSize } from '../elevation/model/items/format.js';
import { itemFacts } from '../elevation/model/items/itemFacts.js';
import { partNumbers } from '../elevation/model/partNumbers.js';
import { roomFinishGroups } from '../elevation/model/roomFinishGroups.js';
import { alphaParts, partName } from './alphaParts.js';

const panelType = (name) => ['LEP', 'REP', 'End Panel'].includes(name) ? 'End Panel' : name;

/** One receiving line per vendor piece, grouped like the shipping list. */
export function doorCheckIn(room, settings) {
  return withBuildCache(() => {
    const { parts, byKey, warnings: numberWarnings } = partNumbers(room, settings);
    const { items, warnings: doorWarnings } = doorLines(room, settings);
    const sheetParts = alphaParts(room, settings, parts);
    const sheetKeys = new Set(sheetParts.lines.map(({ key }) => key));
    const partsByKey = new Map(parts.map((part) => [part.key, part]));
    const factsFor = itemFacts(room, settings);
    const warnings = [...numberWarnings, ...doorWarnings, ...sheetParts.warnings];
    const lines = [];

    for (const item of items) {
      if (item.kind !== 'face' && sheetKeys.has(item.pieceId)) continue;
      let number = byKey.get(item.pieceId);
      if (number === undefined) {
        number = '?';
        warnings.push({ code: 'report-part-unnumbered', pieceId: item.pieceId, key: item.sourceKey });
      }
      const part = partsByKey.get(item.pieceId);
      const type = item.kind === 'face'
        ? ['drawer_front', 'false_front'].includes(item.faceType) ? 'Drawer' : 'Door'
        : part ? panelType(partName(part, factsFor(part))) : 'Panel';
      lines.push({ key: item.sourceKey ?? item.key, number, size: formatSize(item.width, item.height),
        notes: [...item.notes], type, groupId: item.finishGroup.group?.id ?? null });
    }

    sheetParts.lines.forEach((part, index) => {
      for (let copy = 0; copy < part.qty; copy += 1) {
        lines.push({ key: `${part.key}:${index}:${copy}`, number: part.number,
          size: `${part.width} x ${part.height}`, notes: [part.banding, part.note].filter(Boolean),
          type: panelType(part.name), groupId: part.groupId });
      }
    });
    lines.sort((a, b) => (typeof a.number === 'number' ? a.number : Infinity)
      - (typeof b.number === 'number' ? b.number : Infinity));

    const pages = roomFinishGroups(room, settings).flatMap(({ id, resolved }) => {
      const grouped = lines.filter(({ groupId }) => groupId === id)
        .map(({ key, number, size, notes, type }) => ({ key, number, size, notes, type }));
      return grouped.length ? [{ groupId: id, wood: finishGroupWood(resolved),
        finish: finishGroupFinish(resolved), lines: grouped }] : [];
    });
    return { pages, warnings };
  }, room);
}
