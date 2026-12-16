import { withBuildCache } from '../buildCache.js';
import { panelLevels, resolveDoorStyle } from '../doorStyleResolve.js';
import { findDoorDesign } from '../doorStyles.js';
import { findVendor } from '../vendors.js';
import { onCabinetOrder, roomVendors } from '../vendorRules.js';
import { bandItems, moldingRipNotes } from './bandItems.js';
import { cabinetItems } from './cabinetItems.js';
import { drawerItems } from './drawerItems.js';
import { endPieceItems } from './endPieceItems.js';
import { frameItems } from './frameItems.js';
import { formatInch, formatSize } from './format.js';
import { itemFacts } from './itemFacts.js';
import { legItems } from './legItems.js';
import { bandingText, isSheetPart, partBlank } from './partBlanks.js';
import { wallPanelItems } from './wallPanelItems.js';

const producers = new Map();
for (const producer of [bandItems, legItems, wallPanelItems, drawerItems, endPieceItems, frameItems, cabinetItems]) {
  for (const kind of producer.kinds) {
    if (producers.has(kind)) throw new Error(`Duplicate item producer kind: ${kind}`);
    producers.set(kind, producer);
  }
}

const GENERIC = {
  description(item) {
    return item.kind.split('_').map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join(' ');
  },
  size(item, facts) {
    if (!Number.isFinite(item.width) || !Number.isFinite(item.height)) return '';
    const rect = facts.rectangle?.();
    const depth = rect ? rect.front - rect.back : undefined;
    return formatSize(...[item.width, item.height, depth].filter(Number.isFinite));
  },
};

export function producerFor(item) {
  return producers.get(item.source === 'corner_return' ? 'corner_return' : item.kind);
}

export function itemReportContext(room, settings, { shop, numberOf, doorItems }) {
  return { room, settings, shop, numberOf, vendors: roomVendors(room, settings),
    doorNotes: (key) => doorItems.get(key)?.notes };
}

function describeItem(item, facts, ctx) {
  const entry = ctx.room.reportParts?.[item.key];
  const name = entry?.name?.trim();
  if (name) return name;
  const description = (producerFor(item) ?? GENERIC).description(item, facts, ctx);
  if (item.kind === 'molding') return description;
  const resolved = ctx.vendors?.part(item.key);
  const shopBuilt = resolved?.vendor?.id === 'shop' && (resolved.source === 'pick' || facts.style)
    || resolved?.vendor == null && facts.style?.id === 'sheet';
  return shopBuilt ? `Shop-built ${description}` : description;
}

export function itemDescription(room, settings, item) {
  return withBuildCache(() => describeItem(item, itemFacts(room, settings)(item),
    { room, settings, vendors: roomVendors(room, settings) }), room);
}

/** Keep the specified note order, with free text last (#14). */
export function orderedNotes(groups) {
  return Object.entries(groups).sort(([a], [b]) => Number(a) - Number(b))
    .flatMap(([, notes]) => notes).map((note) => note?.trim()).filter(Boolean);
}

/** Shared eligibility and rule text for shipping notes and the part's report picks. */
export function cabinetOrderSheetPart(item, facts, ctx) {
  if (!isSheetPart(item) || !onCabinetOrder(ctx.vendors?.part(item.key), ctx.settings.vendors)) return null;
  const style = facts.style ?? (item.kind === 'leg_panel'
    ? resolveDoorStyle(ctx.room, ctx.settings, 'panel',
      panelLevels(ctx.room, facts.wall, facts.run, facts.run.ends?.[facts.fill.side])).style : null);
  if (style && findDoorDesign(style.designId, ctx.settings.doorDesigns)?.construction === 'five_piece') return null;
  const blank = partBlank(item, facts, ctx);
  return { blank, banding: item.kind === 'molding'
    ? item.molding === 'topMold' ? 'band 1 long edge' : null
    : bandingText(blank?.banding, 'shipping') };
}

export function itemReport(item, facts, ctx) {
  const producer = producerFor(item) ?? GENERIC;
  const vendor = ctx.vendors?.part(item.key);
  const external = vendor?.vendor && vendor.vendor.id !== 'shop'
    && (vendor.source === 'pick' || ['melamine', 'veneer', 'mdf'].includes(vendor.row));
  const frontId = item.kind === 'cabinet' && ctx.room.reportParts?.[item.key]?.frontVendorId;
  const frontVendor = frontId && findVendor(frontId, ctx.settings.vendors);
  const sheet = cabinetOrderSheetPart(item, facts, ctx);
  const entry = ctx.room.reportParts?.[item.key];
  const banding = sheet && (entry?.banding || sheet.banding);
  const ripNotes = vendor?.rips ? moldingRipNotes(item, facts.molding, ctx.settings) : [];
  if (sheet && entry?.banding && vendor?.rips) {
    if (sheet.banding) ripNotes[ripNotes.indexOf(sheet.banding)] = banding;
    else ripNotes.push(banding);
  }
  const vendorNotes = [external ? `from ${vendor.vendor.name}` : null,
    ...(sheet?.blank?.folded ? [`${formatInch(item.kind === 'shelf' ? sheet.blank.height : sheet.blank.width)} ${
      item.kind === 'shelf' ? 'deep' : 'wide'} blank to cut & fold`] : []),
    ...(sheet && item.kind !== 'molding' ? [banding] : []),
    ...ripNotes,
    frontVendor ? frontVendor.id === 'shop' ? 'doors shop-built' : `doors from ${frontVendor.name}` : null];
  return {
    description: describeItem(item, facts, ctx),
    size: producer.size(item, facts, { ...ctx, vendor }),
    notes: orderedNotes({ 0: vendorNotes, 10: sheet ? [] : ctx.doorNotes(item.key), ...producer.notes?.(item, facts, ctx),
      ...(sheet && item.kind === 'shelf' && entry?.shelfFold === 'l' ? { 8: ['L-shape'] } : {}),
      14: [ctx.room.reportParts?.[item.key]?.note] }),
  };
}
