import { boxMaterialNote, interiorMaterialNotes } from '../elevation/model/items/cabinetItems.js';
import { boxBanding, cabinetBoxMaterial, materialText, roomBoxMaterial } from '../elevation/model/boxMaterials.js';
import { boxConstruction } from '../elevation/model/boxConstruction.js';
import { DEFAULT_SETTINGS } from '../elevation/model/constants.js';
import { accessoryText } from '../elevation/model/accessories.js';
import { sheetThickness } from '../elevation/model/doorStyles.js';
import { finishGroupWood, itemFinishGroup } from '../elevation/model/finishGroups.js';
import { finishedSides } from '../elevation/model/finishedSides.js';
import { getInteriorNode } from '../elevation/model/interiorTree.js';
import { hingeNote } from '../elevation/model/items/cabinetItems.js';
import { formatInch } from '../elevation/model/items/format.js';
import { faceOrder, interiorNotes } from '../elevation/model/items/interiorNotes.js';
import { EPSILON } from '../elevation/model/items/shared.js';
import { covers } from '../elevation/model/shelves.js';
import { resolveSink, sinkRoomKind } from '../elevation/model/sinks.js';
import { resolveSlide } from '../elevation/model/slides.js';

const doorFace = ({ type }) => type === 'door' || type === 'pair_door';
const hinged = (face) => doorFace(face) && !face.action;
const withWood = (...text) => text.filter(Boolean).join(', ');
const words = (text) => text.replace(/\b(\d+) as\b/g, '$1-AS').replace(/\b(\d+) ro\b/g, "$1-RO's");

function doorLabel(face) {
  if (!hinged(face)) return '';
  const label = face.type === 'pair_door' ? 'Pair'
    : { left: 'Hinge-Left', right: 'Hinge-Right', top: 'Hinge @ Top', bottom: 'Hinge @ BTM' }[face.hinge] ?? '';
  return face.panelMaterial === 'glass'
    ? { 'Hinge-Left': 'Glass (H-L)', 'Hinge-Right': 'Glass (H-R)', Pair: 'Glass (Pair)' }[label] ?? label
    : label;
}

function agreedDoor(faces) {
  const labels = faces.filter(hinged).map(doorLabel);
  return labels.length && labels.every((label) => label === labels[0]) ? labels[0] : '';
}

const nonHingedPurpose = (leaf) => ['trash', 'hamper'].includes(leaf.purpose);

function noPlateNotes(faces, leaf, appliances) {
  const doors = faces.filter(doorFace);
  const notes = appliances.map((name) => `NPH (${name})`);
  for (const face of doors) {
    const reason = leaf.purpose === 'trash' ? 'Trash' : leaf.purpose === 'hamper' ? 'Hamper'
      : { pullout: 'Pull-out', sliding: 'Sliding', pocket: 'Pocket' }[face.action]
        ?? { top: 'Hinge Top', bottom: 'Hinge BTM' }[face.hinge];
    if (reason) notes.push(`NPH (${reason})`);
  }
  if (!doors.length && !faces.some(({ type }) => ['drawer_front', 'false_front'].includes(type))
    && !appliances.length) notes.push('NPH (No Doors)');
  return [...new Set(notes)];
}

function fixedShelfNotes(interior, settings) {
  const dividers = (interior?.dividers ?? []).filter(({ kind }) => ['fixed', 'double_fixed'].includes(kind));
  if (!dividers.length) return [];
  const half = sheetThickness(settings) / 2;
  const centers = dividers.flatMap(({ kind, fromBottom }) => kind === 'double_fixed'
    ? [fromBottom - half, fromBottom + half] : [fromBottom]).sort((a, b) => a - b);
  const positions = centers.map(formatInch).join(', ');
  return [dividers.some(({ kind }) => kind === 'double_fixed')
    ? `${centers.length}-FS's (Up ${positions})` : `FS Up ${positions}`];
}

/** Reuse shipping's interior formatter for contents, replacing only Alpha's section labels and flags. */
function interiorComments(room, part, facts, settings, faces, door) {
  const data = facts.interiorData();
  const interior = data.interiors.get(part.key);
  if (!interior) return { sections: [], fronts: [], flags: [], consumed: [] };
  const drawer = facts.drawerData();
  const boxes = drawer?.boxes ?? [];
  const roomSlideId = resolveSlide(settings).id;
  const { sectionMaterials } = interiorMaterialNotes(room, settings, facts.leaf, interior);
  const args = { interior, settings, faces, boxes, roomSlideId,
    sectionMaterials,
    shelves: data.shelves.get(part.key), rollouts: data.rollouts.get(part.key), accessories: data.accessories.get(part.key),
    slideNames: new Map(boxes.map(({ path, slideId, slide }) => [path, slideId !== roomSlideId ? slide.name : null])),
    depths: new Map(boxes.map(({ path, depth }) => [path, depth])),
    accessoryTags: new Map(boxes.map(({ path, accessories }) => [path, (accessories ?? [])
      .filter(({ accessory }) => accessory?.attachesTo === 'drawer_box')
      .map(({ accessory, qty }) => `${qty > 1 ? `${qty} ` : ''}${accessoryText(accessory)}`).join(', ')])),
  };
  const original = interiorNotes(args);
  const consumed = [...original.dividers.filter((note) => /^(?:\d+ fs|fs up)/.test(note)),
    ...original.sections, original.fronts].filter(Boolean);
  const physical = interior.physicalSections;
  const byPath = new Map(physical.flatMap((section) => section.members.map((path) => [path, section])));
  const tree = (path, node) => {
    if (!node.children) return { section: byPath.get(path) };
    const children = node.children.map((child, index) => tree(`${path}.${index}`, child))
      .filter((child, index, all) => !child.section || child.section !== all[index - 1]?.section);
    return children.length === 1 && children[0].section ? children[0] : { path, direction: node.direction, children };
  };
  // Flags follow Alpha's face/shelf rules, independently of shipping's line-bore overrides.
  const shelves = new Map([...args.shelves].map(([path, shelf]) => [path, { ...shelf, lineBore: true, hinges: true }]));
  const contents = (section) => {
    const sectionFaces = faces.filter((face) => covers(face, section));
    const appliances = section.members.flatMap((path) => args.accessories?.get(path)?.items ?? [])
      .map(({ accessory }) => settings.shapes?.find(({ id }) => id === accessory?.shapeId))
      .filter((shape) => shape?.kind === 'appliance').map(({ name }) => name);
    const hasShelves = section.members.some((path) => (shelves.get(path)?.count ?? 0) > 0);
    const fronts = sectionFaces.filter(({ type }) => type === 'drawer_front');
    const hasDoorOrOpen = sectionFaces.some((face) => doorFace(face) || face.type === 'open') || !sectionFaces.length;
    const flags = [hasDoorOrOpen && !hasShelves ? 'NLB' : null,
      ...noPlateNotes(sectionFaces, facts.leaf, appliances)].filter(Boolean);
    const single = { ...interior, tree: {}, sections: interior.sections.filter(({ path }) => section.members.includes(path)),
      physicalSections: [{ ...section, key: 'r',
        members: section.members.includes('r') ? section.members : [...section.members, 'r'] }], dividers: [] };
    const notes = interiorNotes({ ...args, interior: single, shelves }).sections.map(words);
    const jux = fronts.some((front, index) => fronts.slice(index + 1).some((other) =>
      Math.abs(front.z + front.height - other.z - other.height) <= EPSILON));
    const tagged = notes.map((note) => note.startsWith("DF's") && jux ? `${note} (Jux)` : note);
    const hinge = !door && !nonHingedPurpose(facts.leaf) ? agreedDoor(sectionFaces) : '';
    return { notes: tagged, flags, hinge };
  };
  const root = tree('r', getInteriorNode(interior.tree, 'r'));
  if (root.section) {
    const { notes, flags } = contents(root.section);
    return { sections: notes.filter((note) => !note.startsWith("DF's")),
      fronts: notes.filter((note) => note.startsWith("DF's")), flags,
      consumed };
  }
  const dividerNotes = (path) => interior.dividers.filter((divider) => divider.path === path
    && ['partition', 'double_partition', 'stretcher'].includes(divider.kind))
    .sort((a, b) => a.index - b.index).map((divider) => {
      if (divider.kind === 'stretcher') return `stretcher up ${formatInch(divider.fromBottom)} oc`;
      const right = divider.dimFrom === 'right';
      return `${divider.kind === 'double_partition' ? 'dbl pt' : 'pt'} ${formatInch(right ? divider.fromRight : divider.fromLeft)} oc from ${right ? 'R' : 'L'}`;
    });
  const describe = (node) => node.children.map((child, index) => {
    const label = node.direction === 'vertical'
      ? index === 0 ? 'Upper' : index === node.children.length - 1 ? 'Lower' : 'Mid'
      : index === 0 ? 'Left' : index === node.children.length - 1 ? 'Right' : 'Mid';
    const notes = child.children ? [...dividerNotes(child.path), ...describe(child)] : (() => {
      const { notes, flags, hinge } = contents(child.section);
      return [hinge, ...notes.filter((note) => !note.startsWith("DF's")),
        ...notes.filter((note) => note.startsWith("DF's")), ...flags].filter(Boolean);
    })();
    return notes.length ? `${label} Sec (${notes.join(', ')})` : null;
  }).filter(Boolean);
  return { sections: describe(root), fronts: original.fronts ? [original.fronts] : [], flags: [],
    consumed };
}

/** Alpha's ordered comments, keeping unconsumed shipping notes at the end. */
export function alphaComments(room, settings, part, facts, shippingNotes) {
  const { leaf, run, wall, piece, scene } = facts;
  const wood = finishGroupWood(itemFinishGroup(room, settings, part), { form: 'sheet', grain: false });
  const layout = scene.faceLayouts.get(part.key);
  const faces = [...(layout?.faces ?? []), ...(layout?.cornerReturn?.legB?.faces ?? [])].sort(faceOrder);
  const door = nonHingedPurpose(leaf) ? '' : agreedDoor(faces);
  const box = boxConstruction(leaf, run, wall);
  const sides = finishedSides(room, wall, run, piece, settings);
  const interior = facts.interiorData().interiors.get(part.key);
  const contents = interiorComments(room, part, facts, settings, faces, door);
  const consumed = new Set(contents.consumed);
  const take = (pattern) => shippingNotes.filter((note) => pattern.test(note)).map((note) => {
    consumed.add(note);
    return note;
  });
  const boxNote = boxMaterialNote(room, part.key, settings);
  const cabinetBox = cabinetBoxMaterial(room, settings, part.key);
  const roomBox = roomBoxMaterial(room, settings);
  const setupKey = ({ material, finish, group }) => JSON.stringify([
    materialText(material, finish), boxBanding(group?.edgeband ? group : material),
  ]);
  const material = setupKey(cabinetBox) !== setupKey(roomBox)
    ? `Second Setup (${materialText(cabinetBox.material, cabinetBox.finish)} Box)` : null;
  const reveals = take(/^RV's/);
  const deck = take(/^deck up /).map((note) => note.replace(/^deck up/, 'Deck Up').replace('(with supports)', '(With Supports)'));
  const construction = take(/^(full top|top & bottom overlay sides|top overlays sides|bottom overlays sides|3\/4" inset back|1\/4" applied back|no back|no deck|no top|top spreaders|bottom spreaders|no left side|no right side|banded bottom)$/);
  const constructionNames = {
    'full top': 'Full Top', 'top & bottom overlay sides': 'Top & BTM OL Left & Right',
    'top overlays sides': 'Top OL Left & Right', 'bottom overlays sides': 'BTM OL Left & Right',
    '3/4" inset back': '3/4" Inset Back', '1/4" applied back': '1/4" Applied Back', 'no back': 'No Back',
    'no deck': 'No Deck', 'no top': 'No Top', 'top spreaders': 'Top Spreaders', 'bottom spreaders': 'BTM Spreaders',
    'no left side': 'No Left Side', 'no right side': 'No Right Side', 'banded bottom': 'Banded BTM',
  };
  let apron;
  if (leaf.purpose === 'sink' && resolveSink(leaf.sink ?? {}, sinkRoomKind(room.name), part.width).mount === 'undermount') {
    const config = { ...DEFAULT_SETTINGS.alphaApron, ...settings.alphaApron };
    const doors = faces.filter(doorFace);
    const top = doors.length ? part.z + part.height - Math.max(...doors.map(({ z, height }) => z + height))
      : layout.reveals.values.top;
    const height = top > config.height ? top + config.dropOverlap
      : part.height < config.shortBoxUnder ? config.shortHeight : config.height;
    apron = `Apron (${withWood(`${formatInch(height)} Tall`, wood, 'Set Back 1/8"')})`;
  }
  const hinge = hingeNote(faces);
  const drawerNotes = new Set((facts.drawerData()?.notes ?? []).map(({ text }) => text));
  const remaining = shippingNotes.filter((note) => !consumed.has(note) && note !== hinge
    && !drawerNotes.has(note) && note !== boxNote
    && !/^from |^doors from |^doors shop-built$|^OP's|^fin |^Shop-built|ProBox|drawing|hinge bore|^bi-fold doors (?:hl|hr|hinge\?)/i.test(note));
  return { finishLeft: sides.left.value, finishRight: sides.right.value, door,
    comments: [material, ...reveals, ...deck, ...fixedShelfNotes(interior, settings), ...contents.sections,
      ...contents.fronts, ...contents.flags, apron,
      ...Object.keys(constructionNames).filter((note) => construction.includes(note)).map((note) => constructionNames[note]),
      box.finTop ? `Fin Top (${withWood(wood, 'Dowel')})` : null,
      box.finBottom ? `Fin BTM (${withWood(wood, 'Dowel')})` : null,
      sides.left.value ? `Fin Left (${withWood(wood, 'Dowel Front Hole')})` : null,
      sides.right.value ? `Fin Right (${withWood(wood, 'Dowel Front Hole')})` : null,
      ...remaining].filter(Boolean) };
}
