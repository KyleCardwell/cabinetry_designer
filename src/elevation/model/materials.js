/**
 * Materials (SPEC-MT1, MATERIALS-PLAN MT-D1): the estimator's `wood_catalog` rows, read only in the
 * designer. Cloud workspaces load the team's rows; the local sandbox uses BUILT_IN_MATERIALS.
 * Picks (finish groups, box material) arrive in MT3 / MT4 and store a material's `id`.
 *
 * A row is a species / material that can come in two forms (Kyle 2026-12-14, SPEC-MT1.2): a sheet
 * (`sheetKind`: what the sheet is) and hardwood (`hardwood`: the row has a board-foot price).
 * "White Oak" = oak veneer + oak lumber; "Paint Grade" = MDF + paint grade lumber; melamine is sheet only.
 *
 * `hardwoodInStock`: the shop keeps this hardwood, so length items are shop-built (MT-D8).
 *
 * Material: { id, name, thickness | null, sheetKind | null, hardwood, hardwoodInStock, edgeband | null,
 *             uses: { box, face, fivePiece, slabDoor }, needsFinish }
 */

export const SHEET_KINDS = [
  { id: 'melamine', label: 'Melamine' },
  { id: 'veneer', label: 'Veneer' },
  { id: 'mdf', label: 'MDF' },
];
const SHEET_KIND_IDS = SHEET_KINDS.map((kind) => kind.id);
const USES = ['box', 'face', 'fivePiece', 'slabDoor'];

const text = (value) => (typeof value === 'string' && value.trim() ? value.trim() : null);

/** A wood_catalog row → a material, or null when it has no id or name. */
export function materialFromRow(row) {
  const id = row?.id;
  const name = text(row?.name);
  if ((typeof id !== 'string' && typeof id !== 'number') || id === '' || !name) return null;
  const thickness = Number(row.thickness);
  const boardFoot = Number(row.bd_ft_price);
  return {
    id: String(id),
    name,
    thickness: Number.isFinite(thickness) && thickness > 0 ? thickness : null,
    sheetKind: SHEET_KIND_IDS.includes(row.sheet_kind) ? row.sheet_kind : null,
    hardwood: row.bd_ft_price !== null && row.bd_ft_price !== undefined && Number.isFinite(boardFoot) && boardFoot > 0,
    hardwoodInStock: row.hardwood_in_stock === true,
    edgeband: text(row.edgeband),
    uses: {
      box: row.box_mat === true,
      face: row.face_mat === true,
      fivePiece: row.five_piece === true,
      slabDoor: row.slab_door === true,
    },
    needsFinish: row.needs_finish === true,
  };
}

export function isMaterial(material) {
  return Boolean(material) && typeof material === 'object'
    && typeof material.id === 'string' && material.id !== ''
    && typeof material.name === 'string' && material.name.trim() !== ''
    && (material.thickness === null || (Number.isFinite(material.thickness) && material.thickness > 0))
    && (material.sheetKind === null || SHEET_KIND_IDS.includes(material.sheetKind))
    && typeof material.hardwood === 'boolean'
    && typeof material.hardwoodInStock === 'boolean'
    && (material.edgeband === null || (typeof material.edgeband === 'string' && material.edgeband.trim() !== ''))
    && Boolean(material.uses) && USES.every((use) => typeof material.uses[use] === 'boolean')
    && typeof material.needsFinish === 'boolean';
}

/** Every entry a material, ids unique. */
export function isMaterialList(list) {
  if (!Array.isArray(list) || !list.every(isMaterial)) return false;
  return new Set(list.map((material) => material.id)).size === list.length;
}

export function findMaterial(materials, id) {
  if (id === null || id === undefined) return null;
  return (materials ?? []).find((material) => material.id === String(id)) ?? null;
}

export function isMelamine(material) {
  return material?.sheetKind === 'melamine';
}

export function materialName(material, color) {
  if (!material) return '';
  return isMelamine(material) && color ? `${color} Melamine` : material.name;
}

/**
 * The materials a picker offers, by name.
 *   'box'      → box_mat rows (box material, MT-D6)
 *   'face'     → face_mat rows (a finish group's material, MT-D2)
 *   'hardwood' → rows that come in hardwood
 */
export function materialOptions(materials, use) {
  const keep = {
    box: (material) => material.uses.box,
    face: (material) => material.uses.face,
    hardwood: (material) => material.hardwood,
  }[use];
  if (!keep) return [];
  return (materials ?? []).filter(keep).sort((a, b) => a.name.localeCompare(b.name));
}

const material = (id, name, thickness, sheetKind, uses, extra = {}) => ({
  id, name, thickness, sheetKind, hardwood: false, hardwoodInStock: false, edgeband: null,
  uses: { box: false, face: false, fivePiece: false, slabDoor: false, ...uses },
  needsFinish: false, ...extra,
});

/** The sandbox's stand-in catalog (local rooms only; cloud rooms use the team's wood_catalog). */
export const BUILT_IN_MATERIALS = [
  material('mat-white-melamine', 'White Melamine', 0.75, 'melamine', { box: true }),
  material('mat-black-melamine', 'Black Melamine', 0.75, 'melamine', { box: true }, { edgeband: 'Black' }),
  material('mat-prefinished-maple', 'Prefinished Maple Ply', 0.75, 'veneer', { box: true }),
  material('mat-textured-melamine', 'Textured Melamine', 0.75, 'melamine', { box: true, face: true, slabDoor: true }),
  material('mat-white-oak', 'White Oak', 0.75, 'veneer', { face: true, fivePiece: true, slabDoor: true }, { hardwood: true, hardwoodInStock: true, needsFinish: true }),
  material('mat-walnut', 'Walnut', 0.75, 'veneer', { face: true, fivePiece: true, slabDoor: true }, { hardwood: true, needsFinish: true }),
  material('mat-paint-grade', 'Paint Grade', 0.75, 'mdf', { face: true, fivePiece: true, slabDoor: true }, { hardwood: true, needsFinish: true }),
];
