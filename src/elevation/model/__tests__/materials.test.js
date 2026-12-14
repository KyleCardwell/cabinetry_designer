import { describe, expect, it } from 'vitest';
import { BUILT_IN_MATERIALS, findMaterial, isMaterialList, materialFromRow, materialOptions } from '../materials.js';

describe('materials (MT1, MT1.2)', () => {
  it('reads a wood_catalog row: sheet kind plus hardwood from the board-foot price', () => {
    expect(materialFromRow({
      id: 'a1', name: ' White Oak ', thickness: 0.75, bd_ft_price: 9.5, box_mat: false, face_mat: true, five_piece: true,
      slab_door: true, needs_finish: true, sheet_kind: 'veneer', edgeband: null, sheet_price: 140, hardwood_in_stock: true,
    })).toEqual({
      id: 'a1', name: 'White Oak', thickness: 0.75, sheetKind: 'veneer', hardwood: true, hardwoodInStock: true, edgeband: null,
      uses: { box: false, face: true, fivePiece: true, slabDoor: true }, needsFinish: true,
    });
    // Sheet only (no board-foot price), a retired kind, a blank edgeband, a 0 thickness.
    expect(materialFromRow({ id: 7, name: 'Black Melamine', thickness: 0, bd_ft_price: null, box_mat: true, sheet_kind: 'solid', edgeband: ' ' }))
      .toMatchObject({ id: '7', thickness: null, sheetKind: null, hardwood: false, hardwoodInStock: false, edgeband: null, uses: { box: true, face: false } });
    expect(materialFromRow({ id: 'x', name: '  ' })).toBeNull();
    expect(materialFromRow({ name: 'No id' })).toBeNull();
  });

  it('offers box, face and hardwood materials by name', () => {
    const names = (use) => materialOptions(BUILT_IN_MATERIALS, use).map((material) => material.name);
    expect(names('box')).toEqual(['Black Melamine', 'Prefinished Maple Ply', 'Textured Melamine', 'White Melamine']);
    expect(names('face')).toEqual(['Paint Grade', 'Textured Melamine', 'Walnut', 'White Oak']);
    expect(names('hardwood')).toEqual(['Paint Grade', 'Walnut', 'White Oak']);
    expect(materialOptions(BUILT_IN_MATERIALS, 'nope')).toEqual([]);
  });

  it('validates lists and finds by id', () => {
    expect(isMaterialList(BUILT_IN_MATERIALS)).toBe(true);
    expect(isMaterialList([...BUILT_IN_MATERIALS, BUILT_IN_MATERIALS[0]])).toBe(false);
    expect(isMaterialList([{ ...BUILT_IN_MATERIALS[0], sheetKind: 'paint_grade' }])).toBe(false);
    expect(findMaterial(BUILT_IN_MATERIALS, 'mat-paint-grade').sheetKind).toBe('mdf');
    expect(findMaterial(BUILT_IN_MATERIALS, null)).toBeNull();
  });
});
