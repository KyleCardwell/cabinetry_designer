import { activeBuildCache, withBuildCache } from './buildCache.js';
import { findLeaf } from './cellTree.js';
import { cabinetFaceLevels, panelLevels, resolveDoorStyle } from './doorStyleResolve.js';
import { findDoorDesign } from './doorStyles.js';
import { finishGroupLevels, itemFinishGroup, resolveFinishGroup } from './finishGroups.js';
import { endPieceDrawnThickness } from './items/endPieceItems.js';
import { itemFacts } from './items/itemFacts.js';
import { EPSILON } from './items/shared.js';
import { wallPanelDrawnThickness } from './items/wallPanelItems.js';
import { roomParts } from './parts.js';
import { findVendor, SHOP_VENDOR, vendorForForm } from './vendors.js';

export const VENDOR_RULES = {
  solid: { fronts: 'doors', panels: 'shop', fillers: 'shop', shelves: 'shop', toeKick: 'shop', topMold: 'shop' },
  melamine: { fronts: 'slab', panels: 'slab', fillers: 'slab', shelves: 'slab', toeKick: 'slab', topMold: 'slab' },
  veneer: { fronts: 'slab', panels: 'slab', fillers: 'slab', shelves: 'slab', toeKick: 'shop', topMold: 'slab' },
  mdf: { fronts: 'slab', panels: 'slab', fillers: 'shop', shelves: 'shop', toeKick: 'shop', topMold: 'shop' },
};

const JOB_FORMS = { doors: 'doorOrder', slab: 'cabinetOrder', box: 'cabinetOrder', drawers: 'drawerBoxOrder' };
/** Who can make a front or panel: the door vendor or the slab vendor. */
export const FRONT_FORMS = ['doorOrder', 'cabinetOrder'];
const LENGTH_COLUMNS = ['fillers', 'toeKick', 'topMold'];
const RIP_COLUMNS = ['toeKick', 'topMold'];

export function doorForm(design, material) {
  return design?.construction === 'five_piece'
    || (design?.slabCore === 'hardwood' && material?.hardwood !== false) ? 'solid' : 'sheet';
}

/** Resolve the material row first, then the column's job and its current vendor. */
export function ruleVendor(vendors, { column, design, finishGroup, nosing = false }) {
  let row = null;
  let job = column;
  if (!['box', 'drawers', 'shop'].includes(column)) {
    row = doorForm(design, finishGroup?.material) === 'solid' ? 'solid'
      : finishGroup?.group ? finishGroup.sheetMaterial?.sheetKind ?? null : null;
    if (!VENDOR_RULES[row]) {
      return { vendor: null, row: null, rips: false, warning: { code: 'vendor-row-missing' } };
    }
    job = VENDOR_RULES[row][column];
    if (row === 'mdf' && column === 'panels' && nosing) job = 'shop';
    if (row !== 'solid' && finishGroup.material?.hardwoodInStock && LENGTH_COLUMNS.includes(column)
      && !(column === 'fillers' && finishGroup.group.grain === 'horizontal')) job = 'shop';
  }
  const form = JOB_FORMS[job];
  const vendor = job === 'shop' ? SHOP_VENDOR : vendorForForm(vendors, form);
  return {
    vendor, row, rips: RIP_COLUMNS.includes(column) && vendor != null && vendor.id !== 'shop',
    warning: vendor ? null : { code: 'vendor-form-missing', form },
  };
}

/** Whether a resolved part or front belongs to the cabinet order vendor. */
export function onCabinetOrder(resolved, vendors) {
  const vendor = vendorForForm(vendors, 'cabinetOrder');
  return vendor != null && resolved?.vendor?.id === vendor.id;
}

/** The order forms whose vendors can make a column's parts. */
function columnForms(column) {
  if (['fronts', 'panels'].includes(column)) return FRONT_FORMS;
  return [column === 'drawers' ? 'drawerBoxOrder' : 'cabinetOrder'];
}

function partColumn(part, facts) {
  if (['end_panel', 'panel', 'wall_end_panel', 'leg_panel'].includes(part.kind) || facts.blindPanel) return 'panels';
  if (['filler', 'leg_filler'].includes(part.kind)) return 'fillers';
  if (part.kind === 'shelf') return 'shelves';
  if (part.kind === 'molding') return RIP_COLUMNS.includes(part.molding) ? part.molding : 'shop';
  if (part.kind === 'cabinet') return 'box';
  if (part.kind === 'rot') return 'drawers';
  return 'shop';
}

/** One resolver per room build; front styles are supplied by the caller's face resolution. */
export function roomVendors(room, settings) {
  return withBuildCache(() => activeBuildCache.byRoom('roomVendors', room, settings, () => {
    const vendors = settings.vendors;
    const parts = new Map(roomParts(room, settings).map((part) => [part.key, part]));
    const factsFor = itemFacts(room, settings);
    const resolvedParts = new Map();
    const runs = new Map((room.walls ?? []).flatMap((wall) => (wall.runs ?? []).map((run) => [run.id, run])));

    function resolve(key, pick, options) {
      const rule = ruleVendor(vendors, options);
      const picked = pick == null ? null : findVendor(pick, vendors);
      const vendor = picked ?? rule.vendor;
      const warnings = [];
      if (pick != null && !picked) warnings.push({ code: 'vendor-unknown', key, id: pick });
      if (!picked && rule.warning) warnings.push({ ...rule.warning, key });
      return { vendor, byRule: rule.vendor, source: picked ? 'pick' : 'rule', row: rule.row,
        rips: RIP_COLUMNS.includes(options.column) && vendor != null && vendor.id !== 'shop', warnings };
    }

    return {
      part(key) {
        if (resolvedParts.has(key)) return resolvedParts.get(key);
        const part = parts.get(key);
        if (!part) return null;
        const facts = factsFor(part);
        let column = partColumn(part, facts);
        let { design } = resolveDoorStyle(room, settings, 'door',
          cabinetFaceLevels(room, facts.wall, facts.run));
        let nosing = false;
        if (column === 'panels') {
          const style = facts.style ?? (part.kind === 'leg_panel'
            ? resolveDoorStyle(room, settings, 'panel', panelLevels(room, facts.wall, facts.run,
              facts.run.ends?.[facts.fill.side])).style : null);
          const panelDesign = style && findDoorDesign(style.designId, settings.doorDesigns);
          // Only a panel's own five-piece design overrides the surrounding door row.
          if (panelDesign?.construction === 'five_piece') {
            design = panelDesign;
            column = 'fronts';
          }
          const drawn = part.kind === 'wall_end_panel'
            ? wallPanelDrawnThickness(part, facts, { room, settings })
            : part.kind === 'leg_panel' ? facts.fill.thickness
              : endPieceDrawnThickness(part, facts, { room, settings });
          nosing = style != null && drawn > style.thickness + EPSILON;
        }
        const result = { forms: columnForms(column), ...resolve(key, room.reportParts?.[key]?.vendorId, {
          column, design, nosing, finishGroup: itemFinishGroup(room, settings, part),
        }) };
        resolvedParts.set(key, result);
        return result;
      },
      front(cabinetId, { style, design }) {
        const run = runs.get(parts.get(cabinetId)?.runId);
        const cabinet = run?.grid ? findLeaf(run.grid, cabinetId) : null;
        return resolve(cabinetId, room.reportParts?.[cabinetId]?.frontVendorId, {
          column: 'fronts', design: design ?? findDoorDesign(style.designId, settings.doorDesigns),
          finishGroup: resolveFinishGroup(settings, finishGroupLevels({ room, run, cabinet })),
        });
      },
    };
  }), room);
}
