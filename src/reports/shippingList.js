import { withBuildCache } from '../elevation/model/buildCache.js';
import { wallLength } from '../elevation/model/geometry.js';
import { partNumbers } from '../elevation/model/partNumbers.js';
import { finishGroupFinish, finishGroupWood } from '../elevation/model/finishGroups.js';
import { roomFinishGroups } from '../elevation/model/roomFinishGroups.js';
import { wallBuiltEnds } from '../elevation/model/wallEndPanels.js';
import { doorLines } from '../elevation/model/items/doorLines.js';
import { itemReport, itemReportContext } from '../elevation/model/items/itemReport.js';
import { EPSILON } from '../elevation/model/items/shared.js';
import { formatSize } from '../elevation/model/items/format.js';
import { itemFacts } from '../elevation/model/items/itemFacts.js';
import { findVendor, VENDOR_FORM_LABELS } from '../elevation/model/vendors.js';

/** Collapse repeated faces and missing material rows into room-level shipping warnings. */
function vendorWarnings(parts, fronts, ctx) {
  const missingParts = new Set();
  const missingFronts = new Set();
  const forms = new Set();
  const unknown = new Set();
  const collect = (resolved, front = false) => {
    for (const warning of resolved?.warnings ?? []) {
      if (warning.code === 'vendor-row-missing') {
        (front ? missingFronts : missingParts).add(ctx.numberOf(warning.key));
      } else if (warning.code === 'vendor-form-missing') forms.add(warning.form);
      else if (warning.code === 'vendor-unknown') unknown.add(ctx.numberOf(warning.key));
    }
  };
  for (const part of parts) {
    collect(ctx.vendors.part(part.key));
    const pick = part.kind === 'cabinet' && ctx.room.reportParts?.[part.key]?.frontVendorId;
    if (pick && !findVendor(pick, ctx.settings.vendors)) unknown.add(part.number);
  }
  for (const front of fronts) collect(ctx.vendors.front(front.key, front), true);
  const numbers = (set) => [...set].sort((a, b) => a - b).join(', ');
  const missing = [missingParts.size ? `parts ${numbers(missingParts)}` : null,
    missingFronts.size ? `doors on ${numbers(missingFronts)}` : null].filter(Boolean);
  return [
    ...(missing.length ? [{ code: 'vendor-row-missing',
      message: `No vendor for ${missing.join('; ')}. Pick a finish group whose material has a sheet kind.` }] : []),
    ...[...forms].map((form) => ({ code: 'vendor-form-missing', form,
      message: `No vendor gets the ${VENDOR_FORM_LABELS[form]} form (Shop settings, Vendors).` })),
    ...[...unknown].sort((a, b) => a - b).map((number) => ({ code: 'vendor-unknown', number,
      message: `Part ${number}: its picked vendor was removed; using the shop's rules.` })),
  ];
}

/** One planned-length reason per island/peninsula wall, shared by both faces. */
function wallLengthNotes(room, settings) {
  if (settings.runFlex === 0) return [];
  return (room.walls ?? []).flatMap((wall) => {
    if (wall.thickness !== 0) return [];
    const { start, end } = wallBuiltEnds(wall);
    if (Math.abs(start + end) <= EPSILON) return [];
    const planned = wallLength(wall);
    const attached = ['start', 'end'].some((endpoint) => wall.connections?.[endpoint] || wall.landings?.[endpoint]);
    const name = wall.name?.trim() || (attached ? 'Peninsula' : 'Island');
    return [`${name} ${formatSize(planned + start + end)} (planned ${formatSize(planned)})`];
  });
}

export function shippingList(room, settings, shop = settings) {
  return withBuildCache(() => {
    const { parts, warnings } = partNumbers(room, settings);
    const numbers = new Map(parts.map(({ key, number }) => [key, number]));
    const numberOf = (id) => numbers.get(id);
    const factsFor = itemFacts(room, settings);
    const doors = doorLines(room, settings).items;
    const doorItems = new Map(doors
      .filter(({ kind }) => kind !== 'face').map((item) => [item.key, item]));
    const ctx = itemReportContext(room, settings, { shop, numberOf, doorItems });
    const vendorIssues = vendorWarnings(parts, doors.filter(({ kind }) => kind === 'face'), ctx);
    const rows = parts
      .sort((a, b) => a.number - b.number).map((part) => ({
        number: part.number, key: part.key, kind: part.kind,
        ...itemReport(part, factsFor(part), ctx),
      }));
    rows.push({ number: null, key: 'adjustable-shelves', kind: 'adjustable_shelves',
      description: 'Adjustable Shelves', notes: [], size: '' });
    const groups = roomFinishGroups(room, settings);
    const sections = groups.length > 1 ? groups.map(({ id, resolved, partKeys }, index) => {
      const keys = new Set(partKeys);
      return { groupId: id, wood: finishGroupWood(resolved), finish: finishGroupFinish(resolved),
        rowKeys: rows.filter(({ key }) => keys.has(key) || (index === 0 && key === 'adjustable-shelves'))
          .map(({ key }) => key) };
    }) : null;
    return { rows, ...(sections ? { sections } : {}),
      wallNotes: [...wallLengthNotes(room, settings), ...vendorIssues.map(({ message }) => message)],
      roomNote: room.reportNote?.trim() || null, warnings: [...warnings, ...vendorIssues] };
  }, room);
}
