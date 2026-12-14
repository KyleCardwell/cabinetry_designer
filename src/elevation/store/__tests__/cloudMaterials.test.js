import { afterEach, describe, expect, it } from 'vitest';
import { BUILT_IN_MATERIALS } from '../../model/materials.js';
import { DEFAULT_SETTINGS } from '../../model/constants.js';
import { buildSettingsSnapshot, settingsFromSnapshot } from '../../model/settingsSnapshot.js';
import { teamSettingsFromRow, teamSettingsToRow } from '../../model/cloudRows.js';
import { openCloudWorkspace } from '../cloudThunks.js';
import { resetPresenceForTests } from '../presenceThunks.js';
import { cloudStore, fakeDesignApi } from './helpers/fakeDesignApi.js';

afterEach(() => resetPresenceForTests());

const rows = [
  { id: 'b1', name: 'Black Melamine', thickness: 0.75, box_mat: true, sheet_kind: 'melamine', edgeband: 'Black' },
  { id: 'w1', name: 'Walnut', face_mat: true, five_piece: true, sheet_kind: 'veneer', bd_ft_price: 14.5 },
  { id: 'b1', name: 'Black Melamine (dup)', box_mat: true },
  { id: 'x', name: '' },
];

describe('shop materials (MT1)', () => {
  it('loads the team wood_catalog as read-only settings.materials', async () => {
    const api = fakeDesignApi({ materials: rows });
    const store = cloudStore(api);
    expect(await store.dispatch(openCloudWorkspace())).toEqual({ ok: true });
    const { settings, message } = store.getState().elevation;
    expect(settings.materials.map(({ id, name, sheetKind, hardwood, edgeband }) => [id, name, sheetKind, hardwood, edgeband])).toEqual([
      ['b1', 'Black Melamine', 'melamine', false, 'Black'], ['w1', 'Walnut', 'veneer', true, null],
    ]);
    expect(message).toBeNull();
    // Never stored in the shop standard row.
    expect(teamSettingsToRow(settings).materials).toBeUndefined();
    expect(teamSettingsFromRow({}).materials).toBeUndefined();
  });

  it('opens with empty materials and a note when the catalog can\'t be read', async () => {
    const api = fakeDesignApi();
    api.replies.listMaterials = { ok: false, reason: 'error', message: 'column wood_catalog.sheet_kind does not exist' };
    const store = cloudStore(api);
    expect(await store.dispatch(openCloudWorkspace())).toEqual({ ok: true });
    expect(store.getState().elevation.settings.materials).toEqual([]);
    expect(store.getState().elevation.message).toContain("The shop's materials couldn't be loaded (column wood_catalog.sheet_kind does not exist)");
  });

  it('sandbox defaults to the built-in list; an issued version keeps its materials', () => {
    expect(DEFAULT_SETTINGS.materials).toBe(BUILT_IN_MATERIALS);
    const settings = { ...structuredClone(DEFAULT_SETTINGS), materials: [structuredClone(BUILT_IN_MATERIALS[1])] };
    const snapshot = buildSettingsSnapshot({ settings, document: { materialId: 'mat-black-melamine' } });
    expect(snapshot.settings.materials).toBeUndefined();
    expect(settingsFromSnapshot(snapshot).settings.materials.map((material) => material.id)).toEqual(['mat-black-melamine']);
    delete snapshot.materials; // issued before MT1
    expect(settingsFromSnapshot(snapshot).settings.materials).toEqual(BUILT_IN_MATERIALS);
  });
});
