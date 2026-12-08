import { expect, it } from 'vitest';
import { room, run, wall } from '../../../test/builders.js';
import { bottomPartSections, belowRunReveal, createBottomPart, frameBottomParts,
  isBottomPart, resolveLightRail } from '../bottoms.js';
import { CABINET_TYPE_IDS, DEFAULT_SETTINGS } from '../constants.js';
import { resolveProfile } from '../profile.js';
import { roomDiagnostics, syncRoom } from '../roomSync.js';
import { effectiveSettings } from '../effectiveSettings.js';
import { isRoom } from '../../store/documentValidation.js';
import { toRoomDocument } from '../../store/persistence.js';
import { runSections } from '../runSections.js';
import { bandParts } from '../bandParts.js';
import { canStretch } from '../sectionProfiles.js';
import { warningBandId } from '../heightBands.js';

const points = [[0, 0], [0, -2], [-0.75, -2], [-0.75, -0.5], [-2, -0.5], [-2, 0]];
const lr1 = {
  id: 'lr1', kind: 'light_rail', name: 'Rail', archived: true,
  geometry: {
    units: 'in', points: Object.fromEntries(points.map((point, i) => [String(i), point])),
    loops: [{ id: 'loop', closed: true, segs: points.map((_, i) => ({
      type: 'line', from: String(i), to: String((i + 1) % points.length),
    })) }],
  },
};
const settings = { ...DEFAULT_SETTINGS, sectionProfiles: [lr1] };

it.each([
  ['standard box', {}, {}, {}, false, 1.5, 'box', 'cover', false, null],
  ['project height', { lightRailHeight: 2 }, {}, {}, false, 2, 'box', 'cover', false, null],
  ['typed height', { lightRailHeight: 2 }, {}, { height: 1.75 }, false, 1.75, 'box', 'cover', false, null],
  ['Euro faces', {}, {}, { front: 'faces' }, false, 1.5, 'faces', 'flush', false, null],
  ['Euro legacy flush', {}, {}, { front: undefined, doors: 'flush' }, false, 1.5, 'faces', 'flush', false, null],
  ['frame legacy flush', {}, {}, { front: undefined, doors: 'flush' }, true, 1.5, 'box', 'flush', false, null],
  ['frame faces', {}, {}, { front: 'faces' }, true, 1.5, 'faces', 'visible', false, null],
  ['picked profile', {}, { lightRailProfileId: 'lr1' }, {}, false, 2, 'box', 'cover', false, 'lr1'],
  ['part standard verify', {}, { lightRailProfileId: 'lr1' }, { profileId: null, verify: true }, false, 1.5, 'box', 'cover', true, null],
  ['inherited verify', {}, { lightRailProfileId: 'lr1', lightRailVerify: true }, {}, false, 2, 'box', 'cover', true, 'lr1'],
  ['missing profile', {}, { lightRailProfileId: 'gone' }, {}, false, 1.5, 'box', 'cover', false, null],
])('resolves light rail heights, fronts, doors and sections for %s (DT6)',
  (_name, defaults, roomProfile, partFields, frame, height, front, doors, verify, pickedId) => {
    const using = { ...settings, defaultProfile: { ...settings.defaultProfile, ...defaults } };
    const part = { id: 'rail', kind: 'light_rail', doors: 'cover', front: 'box', ...partFields };
    const upper = run({ cabinetTypeId: CABINET_TYPE_IDS.UPPER, z: 54, depth: 12,
      ...(frame ? { _frame: { drop: 0 } } : {}), bottom: [part] });
    const profile = resolveProfile(using, room({ profile: roomProfile }), wall());
    const resolved = resolveLightRail(profile, using, upper, part);
    expect(resolved).toMatchObject({ height, front, doors, verify });
    expect(resolved.picked?.id ?? null).toBe(pickedId);
    upper._bottom = { rail: resolved };
    const [section] = bottomPartSections(upper, { back: 0, boxFront: 12, faceFront: 12.875 }, using);
    const f = front === 'faces' ? 12.875 : 12;
    expect(section).toMatchObject({ z: 54 - height, height, front: f, back: f - (pickedId ? 2 : 3.25) });
    expect(section.outline).toEqual(pickedId ? points.map(([x, y]) => [f + x, 54 + y, 0]) : [
      [f - 0.75, 54 - height, 0], [f, 54 - height, 0], [f, 54, 0],
      [f - 3.25, 54, 0], [f - 3.25, 53.25, 0], [f - 0.75, 53.25, 0],
    ]);
    expect(belowRunReveal(upper, using)).toBe(doors === 'cover' ? -height - 0.125 : doors === 'flush' ? 0.125 : null);
    if (frame && front === 'faces') expect(frameBottomParts(upper).height).toBe(0);
    expect(resolved.warnings).toEqual(roomProfile.lightRailProfileId === 'gone'
      ? [{ code: 'molding-profile-missing', slot: 'light_rail' }] : []);
  });

it('creates automatic light rails and validates their optional settings (DT6)', () => {
  const part = createBottomPart('light_rail', settings);
  expect(part).toEqual({ id: expect.any(String), kind: 'light_rail', front: 'box', doors: 'cover' });
  expect(isBottomPart(part)).toBe(true);
  expect(canStretch('light_rail')).toBe(false);
  expect(isBottomPart({ ...part, height: 1.75, profileId: null, verify: true })).toBe(true);
  expect(isBottomPart({ ...part, profileId: 'lr1', front: 'faces' })).toBe(true);
  for (const fields of [{ height: 0 }, { height: NaN }, { front: 'wall' }, { profileId: 1 }, { verify: false }]) {
    expect(isBottomPart({ ...part, ...fields })).toBe(false);
  }
  for (const fields of [{ front: 'box' }, { profileId: null }, { verify: true }]) {
    expect(isBottomPart({ ...createBottomPart('panel', settings), ...fields })).toBe(false);
  }
});

it('derives and removes light rail settings before resolving the face frame (DT6)', () => {
  const source = room({ wallOrder: ['wall-1'], style: { cabinetStyleId: 14, beadWidth: 0.25 },
    profile: { lightRailProfileId: 'lr1' }, walls: [wall({ runs: [run({
      cabinetTypeId: CABINET_TYPE_IDS.UPPER, z: 54, depth: 12,
      bottom: [{ id: 'rail', kind: 'light_rail', doors: 'cover', front: 'faces' }],
    })] })] });
  expect(isRoom(source)).toBe(true);
  const synced = syncRoom(source, settings);
  const upper = synced.walls[0].runs[0];
  expect(upper._bottom).toEqual({ rail: { height: 2, front: 'faces', doors: 'visible', profileId: 'lr1', verify: false } });
  expect(frameBottomParts(upper).height).toBe(0);
  expect(toRoomDocument(synced).walls[0].runs[0]).not.toHaveProperty('_bottom');
  const section = runSections(synced, synced.walls[0], upper, settings).find(({ piece }) => piece === 'light_rail');
  expect(bandParts(synced, synced.walls[0], 'front', settings).find(({ kind }) => kind === 'light_rail'))
    .toMatchObject({ back: section.back, front: section.front });
  upper.bottom = [];
  expect(syncRoom(synced, settings).walls[0].runs[0]).not.toHaveProperty('_bottom');
  source.profile.lightRailProfileId = 'gone';
  expect(roomDiagnostics(source, settings)[upper.id].warnings)
    .toContainEqual({ code: 'molding-profile-missing', slot: 'light_rail' });
});

it('inherits light rail picks and verification at each level and falls back from open profiles (DT6)', () => {
  const using = effectiveSettings({ settings,
    layers: {
      project: { values: { defaultProfile: { lightRailHeight: 2, lightRailProfileId: 'lr1', lightRailVerify: true } } },
      phase: { values: { defaultProfile: { lightRailHeight: 2.25 } } },
    },
  }, room());
  expect(resolveProfile(using, room(), wall())).toMatchObject({ lightRailHeight: 2.25, lightRailProfileId: 'lr1', lightRailVerify: true });
  const profile = resolveProfile(using, room({ profile: { lightRailProfileId: null } }),
    wall({ profile: { lightRailProfileId: 'lr1', lightRailVerify: true } }));
  expect(profile).toMatchObject({ lightRailProfileId: 'lr1', lightRailVerify: true });
  const openSettings = { ...settings, sectionProfiles: [{ ...lr1, geometry: { ...lr1.geometry,
    loops: [{ ...lr1.geometry.loops[0], closed: false, segs: lr1.geometry.loops[0].segs.slice(0, -1) }],
  } }] };
  expect(resolveLightRail(profile, openSettings, run(), { doors: 'cover' }))
    .toMatchObject({ picked: null, height: 2.25, warnings: [{ code: 'molding-profile-open', slot: 'light_rail' }] });
  expect(warningBandId({ code: 'molding-profile-open', slot: 'light_rail' })).toBe('lightRail');
});
