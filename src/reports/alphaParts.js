import { sheetThickness } from '../elevation/model/doorStyles.js';
import { finishGroupFinish, finishGroupWood, itemFinishGroup } from '../elevation/model/finishGroups.js';
import { roomFinishGroups } from '../elevation/model/roomFinishGroups.js';
import { onCabinetOrder, roomVendors } from '../elevation/model/vendorRules.js';
import { moldingRips } from '../elevation/model/items/bandItems.js';
import { doorLines } from '../elevation/model/items/doorLines.js';
import { formatInch } from '../elevation/model/items/format.js';
import { itemFacts } from '../elevation/model/items/itemFacts.js';
import { cabinetOrderSheetPart, itemDescription } from '../elevation/model/items/itemReport.js';
import { bandingName, bandingText, isSheetPart } from '../elevation/model/items/partBlanks.js';

const sheetText = (resolved) => finishGroupWood(resolved, { form: 'sheet', grain: false });
const setupKey = (resolved) => JSON.stringify([
  resolved.sheetMaterial?.id, resolved.group?.finish, bandingName(resolved), resolved.group?.grain,
]);
const sizeText = (value) => formatInch(value).replace(/"$/, '');

export function partName(part, facts) {
  if (facts.blindPanel) return 'Blind Panel';
  switch (part.kind) {
    case 'filler': return facts.scene?.tees.some((tee) => tee.id === part.key || tee.pieceId === part.key)
      ? 'T-Filler' : 'Filler';
    case 'leg_filler': return 'Filler';
    case 'end_panel':
    case 'leg_panel': {
      const side = facts.end ?? facts.fill?.side ?? facts.corner?.side;
      return side === 'left' ? 'LEP' : side === 'right' ? 'REP' : 'Panel';
    }
    case 'wall_end_panel': return 'End Panel';
    case 'shelf': return 'Floating Shelf';
    case 'molding': return part.molding === 'toeKick' ? 'Toe Skin' : 'Top Mold';
    default: return 'Panel';
  }
}

/** Sheet lines and the independently filled parts halves of Alpha's two setups. */
export function alphaParts(room, settings, parts) {
  const vendors = roomVendors(room, settings);
  const factsFor = itemFacts(room, settings);
  const ctx = { room, settings, vendors };
  const lines = [];
  const warnings = [];
  const lineGroups = new Set();
  const doorGroups = new Set();
  const groups = roomFinishGroups(room, settings);
  const first = groups[0];
  const resolvedById = new Map(groups.map(({ id, resolved }) => [id, resolved]));
  const thirdParts = new Map();

  for (const part of parts) {
    if (part.kind === 'cabinet' || !onCabinetOrder(vendors.part(part.key), settings.vendors)) continue;
    if (!isSheetPart(part)) {
      if (vendors.part(part.key).source === 'pick') warnings.push({ code: 'alpha-unsupported-part',
        message: `Part ${part.number}: ${itemDescription(room, settings, part)} isn't on the cabinet order; order it separately.` });
      continue;
    }
    const facts = factsFor(part);
    const sheet = cabinetOrderSheetPart(part, facts, ctx);
    if (!sheet) continue;
    const resolved = itemFinishGroup(room, settings, part);
    const groupId = resolved.group?.id ?? null;
    const entry = room.reportParts?.[part.key];
    const note = entry?.note?.trim() || '';
    const ripBanding = part.molding === 'topMold' ? { w: 0, h: 1 } : null;
    const banding = entry?.banding || sheet.banding;
    const comment = entry?.banding || bandingText(sheet.blank?.banding ?? ripBanding, 'alpha');
    const blanks = sheet.blank ? [{ ...sheet.blank, count: 1 }] : moldingRips(part, facts.molding, settings)
      .map((rip) => ({ ...rip, height: 96, depth: resolved.sheetMaterial?.thickness ?? sheetThickness(settings) }));
    const bySize = new Map();
    for (const blank of blanks) {
      const key = JSON.stringify([blank.width, blank.height, blank.depth]);
      if (bySize.has(key)) bySize.get(key).count += blank.count;
      else bySize.set(key, { ...blank });
    }
    const across = Math.max(...blanks.map((blank) => part.kind === 'shelf' ? blank.height : blank.width));
    if (across > 48) warnings.push({ code: 'alpha-wide-blank',
      message: `Part ${part.number}: its ${formatInch(across)} blank is wider than a 48" sheet.` });
    for (const blank of bySize.values()) lines.push({
      kind: 'part', key: part.key, groupId, number: part.number, qty: blank.count, name: partName(part, facts),
      width: sizeText(blank.width), height: sizeText(blank.height), depth: sizeText(blank.depth),
      banding, note, comments: [comment, note].filter(Boolean),
    });
    if (blanks.length) lineGroups.add(groupId);
  }

  const fronts = doorLines(room, settings).items.filter((front) => front.kind === 'face'
    && front.design.construction !== 'five_piece' && onCabinetOrder(front, settings.vendors));
  for (const front of fronts) doorGroups.add(front.finishGroup.group?.id ?? null);
  const second = groups.find(({ id, resolved }) => (lineGroups.has(id) || doorGroups.has(id))
    && setupKey(resolved) !== setupKey(first.resolved));
  const keys = [first, second].filter(Boolean).map(({ resolved }) => setupKey(resolved));
  const setupComment = (groupId) => {
    const resolved = resolvedById.get(groupId);
    const index = keys.indexOf(setupKey(resolved));
    if (index === 0) return null;
    const wood = sheetText(resolved);
    if (index < 0) return `(${wood})`;
    const finish = wood === sheetText(first.resolved) ? finishGroupFinish(resolved) : '';
    return `Second Setup (${[wood, finish].filter(Boolean).join(' - ')})`;
  };
  for (const line of lines) {
    const comment = setupComment(line.groupId);
    if (comment) line.comments.unshift(comment);
    if (!keys.includes(setupKey(resolvedById.get(line.groupId)))) thirdParts.set(line.key, line.number);
  }
  const numbers = new Map(parts.map(({ key, number }) => [key, number]));
  for (const front of fronts) {
    if (!keys.includes(setupKey(front.finishGroup))) thirdParts.set(front.key, numbers.get(front.key));
  }
  for (const number of thirdParts.values()) warnings.push({ code: 'alpha-third-sheet-material',
    message: `Part ${number}: a third sheet material; the cabinet order form has two setups.` });

  const setups = [first, second].filter(Boolean).map(({ id, resolved }) => {
    const material = sheetText(resolved);
    const half = (included) => ({ face: included ? material : 'By others', edge: included ? bandingName(resolved) : '' });
    const supplied = lineGroups.has(id) || doorGroups.has(id);
    return { finished: { face: material }, doors: half(doorGroups.has(id)), panels: half(lineGroups.has(id)),
      grain: supplied ? { vertical: 'Vertical', horizontal: 'Horizontal' }[resolved.group?.grain] ?? '' : '' };
  });
  return { lines, setups, warnings };
}
