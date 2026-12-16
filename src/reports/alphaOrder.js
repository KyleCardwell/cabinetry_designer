import { boxBanding, cabinetBoxMaterial, materialText, roomBoxMaterial } from '../elevation/model/boxMaterials.js';
import { withBuildCache } from '../elevation/model/buildCache.js';
import { CABINET_TYPE_IDS, DEFAULT_SETTINGS } from '../elevation/model/constants.js';
import { resolveDoorStyle } from '../elevation/model/doorStyleResolve.js';
import { drawerBoxLines } from '../elevation/model/items/drawerBoxLines.js';
import { formatInch } from '../elevation/model/items/format.js';
import { partNumbers } from '../elevation/model/partNumbers.js';
import { itemFacts } from '../elevation/model/items/itemFacts.js';
import { resolveSlide } from '../elevation/model/slides.js';
import { isInsetStyle, resolveStyle, styleReveals, typeStandardReveals } from '../elevation/model/styles.js';
import { roomVendors } from '../elevation/model/vendorRules.js';
import { vendorForForm } from '../elevation/model/vendors.js';
import { alphaNameFor } from './alphaName.js';
import { alphaComments } from './alphaComments.js';
import { alphaParts } from './alphaParts.js';
import { shippingList } from './shippingList.js';

const { BASE, UPPER, TALL } = CABINET_TYPE_IDS;
const formatReveal = (value) => value < 0 ? `OH +${formatInch(-value)}` : formatInch(value);

function revealData(room, settings) {
  const style = resolveStyle(settings, room);
  const framed = isInsetStyle(style);
  const gap = settings.frameDoorGap ?? DEFAULT_SETTINGS.frameDoorGap;
  const standard = (type) => framed ? styleReveals(style, type, settings) : typeStandardReveals(style, type, settings);
  const base = standard(BASE);
  const wall = standard(UPPER);
  const tall = standard(TALL);
  const edges = (top, bottom) => ({
    top: formatReveal(top + (framed ? gap : 0)),
    bottom: formatReveal(bottom + (framed ? gap : 0)),
  });
  const reveals = {
    base: edges(base.top, base.bottom),
    wall: edges(wall.top, wall.bottom),
    hanging: edges(base.top, wall.bottom),
    tall: edges(tall.top, tall.bottom),
    sides: { left: formatReveal(base.left + (framed ? gap : 0)),
      right: formatReveal(base.right + (framed ? gap : 0)) },
    horizontal: formatReveal(framed
      ? (settings.insetFrame?.midRail ?? DEFAULT_SETTINGS.insetFrame.midRail) + 2 * gap
      : base.horizontal),
    vertical: formatReveal(framed ? 2 * gap : base.vertical),
  };
  if (!framed) return { reveals, faceFrame: null };
  const { style: door } = resolveDoorStyle(room, settings, 'door', [{ level: 'room', node: room }]);
  return { reveals, faceFrame: {
    frameThickness: formatInch(settings.insetFrame?.thickness ?? DEFAULT_SETTINGS.insetFrame.thickness),
    doorThickness: formatInch(door.thickness),
    frameDoorGap: formatInch(gap),
    bumper: formatInch(settings.bumperThickness ?? DEFAULT_SETTINGS.bumperThickness),
  } };
}

function cabinetSetup(title, boxes, banding, header, slide, finishedFace) {
  const drawerMaterial = header.vendorNames.drawerBoxOrder ? `By others (${header.vendorNames.drawerBoxOrder})` : 'By others';
  return {
    title,
    box: { face: boxes, core: '', back: '', edge: banding, shelf: boxes, shelfEdge: banding },
    finished: { face: finishedFace, core: '', back: header.boxes },
    drawer: { guides: slide.name, material: drawerMaterial },
    rollout: { guides: slide.name, material: drawerMaterial },
    doors: { face: 'By others', edge: '' },
    panels: { face: 'By others', edge: '' },
    grain: '',
  };
}

/** Collect Alpha's order header, independent setup halves and numbered order lines. */
export function alphaOrder(room, settings, header) {
  return withBuildCache(() => {
    const slide = resolveSlide(settings);
    const slides = new Set([slide.name]);
    for (const { box } of drawerBoxLines(room, settings)) slides.add(box.slide.name);
    const roomBox = roomBoxMaterial(room, settings);
    const roomBanding = boxBanding(roomBox.group?.edgeband ? roomBox.group : roomBox.material);
    const edgeband = header.edgebandAlert?.trim()
      || (roomBox.group?.edgeband || roomBox.material?.edgeband ? `Edgeband: ${roomBanding}`
        : "Edgeband: Alpha's Choice (sample provided)");
    const { parts, warnings: numberWarnings } = partNumbers(room, settings);
    const warnings = [...numberWarnings];
    const sheetParts = alphaParts(room, settings, [...parts].sort((a, b) => a.number - b.number));
    warnings.push(...sheetParts.warnings);
    const finishedFace = sheetParts.setups[0].finished.face;
    const setups = [cabinetSetup('1st Cabinet Setup', materialText(roomBox.material, roomBox.finish), roomBanding, header, slide, finishedFace)];
    const partsByKey = new Map(parts.map((part) => [part.key, part]));
    const factsFor = itemFacts(room, settings);
    const vendors = roomVendors(room, settings);
    const boxVendor = vendorForForm(settings.vendors, 'cabinetOrder');
    const ordersCabinet = (key) => {
      const { vendor } = vendors.part(key);
      return vendor == null || vendor.id === boxVendor?.id;
    };
    const lines = shippingList(room, settings).rows
      .filter(({ kind, key }) => kind === 'cabinet' && ordersCabinet(key))
      .map((row) => {
        const part = partsByKey.get(row.key);
        const name = alphaNameFor(room, settings, part);
        const [width, height, depth] = row.size.split(' x ');
        return { kind: 'cabinet', number: row.number, qty: 1, name, width, height, depth,
          ...alphaComments(room, settings, part, factsFor(part), row.notes) };
      });
    for (const part of parts.filter(({ kind }) => kind === 'cabinet').sort((a, b) => a.number - b.number)) {
      const { key, number } = part;
      if (!ordersCabinet(key)) continue;
      const { material, finish, group } = cabinetBoxMaterial(room, settings, key);
      const banding = boxBanding(group?.edgeband ? group : material);
      const setup = cabinetSetup('2nd Cabinet Setup', materialText(material, finish), banding, header, slide, finishedFace);
      if (JSON.stringify(setup.box) === JSON.stringify(setups[0].box)) continue;
      if (setups.length === 1) setups.push(setup);
      else if (JSON.stringify(setup.box) !== JSON.stringify(setups[1].box)) {
        warnings.push({ code: 'alpha-third-box-material',
          message: `Cab ${number}: a third box setup; the cabinet order form has two setups.` });
      }
    }
    if (sheetParts.setups.length > setups.length) {
      setups.push({ ...setups[0], title: '2nd Cabinet Setup' });
    }
    setups.forEach((setup, index) => {
      const half = sheetParts.setups[index] ?? sheetParts.setups[0];
      setup.finished = { ...setup.finished, ...half.finished };
      setup.doors = half.doors;
      setup.panels = half.panels;
      setup.grain = half.grain;
    });
    lines.push(...sheetParts.lines);
    return {
      jobName: header.job ? `${header.job} - ${header.orderRoom}` : header.orderRoom,
      date: header.date,
      company: { ...header.company, name: header.alphaAccount },
      shipping: header.shipping,
      hardware: { hingesAndPlates: false, drawerGuides: false, rolloutGuides: false,
        adjustablePins: false, fileRails: false, other: false },
      hingeBore: '',
      hingeStyle: '',
      specialInstructions: [`Drawer Guides: ${[...slides].join(', ')}`, edgeband, room.reportNote?.trim()].filter(Boolean),
      ...revealData(room, settings),
      setups,
      lines,
      warnings,
    };
  }, room);
}
