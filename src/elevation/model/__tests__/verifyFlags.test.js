import { expect, it } from 'vitest';
import { room, run, wall } from '../../../test/builders.js';
import { DEFAULT_SETTINGS } from '../constants.js';
import { resolveProfile, runMoldingVerify } from '../profile.js';
import { resolveSettings } from '../settingsResolve.js';

it.each([
  [{ project: { crownProfileId: 'cr45', crownVerify: true } }, 'crownVerify', true],
  [{ project: { crownProfileId: 'cr45', crownVerify: true },
    roomProfile: { crownProfileId: 'cr60' } }, 'crownVerify', false],
  [{ project: { crownProfileId: 'cr45', crownVerify: true },
    roomProfile: { crownProfileId: 'cr60', crownVerify: true } }, 'crownVerify', true],
  [{ project: { crownProfileId: 'cr45' }, phase: { crownVerify: true } }, 'crownVerify', false],
  [{ team: { crownProfileId: 'cr45', crownVerify: true } }, 'crownVerify', false],
  [{ project: { crownProfileId: 'cr45', crownVerify: true },
    wallProfile: { crownProfileId: 'cr60' } }, 'crownVerify', false],
  [{ roomProfile: { furnitureBaseProfileId: null, furnitureBaseVerify: true } }, 'furnitureBaseVerify', true],
])('resolves the verify flag with the level setting its pick: %j, %s = %s (DT4.1)', (input, flag, expected) => {
  const chain = ['team', 'project', 'phase'].map((level) => ({
    level, values: { defaultProfile: input[level] ?? {} },
  }));
  const settings = resolveSettings(chain);
  const currentRoom = room({ profile: input.roomProfile ?? {} });
  const currentWall = input.wallProfile ? wall({ profile: input.wallProfile }) : undefined;
  const profile = resolveProfile(settings, currentRoom, currentWall);
  expect(profile[flag]).toBe(expected);
  expect(profile).toMatchObject({
    crownVerify: expect.any(Boolean), topMoldVerify: expect.any(Boolean), furnitureBaseVerify: expect.any(Boolean),
  });
  if (input.wallProfile) expect(resolveProfile(settings, currentRoom).crownVerify).toBe(true);
  if (flag === 'furnitureBaseVerify') {
    expect(runMoldingVerify(profile, run({ overrides: { furnitureBaseProfileId: 'fb4' } })))
      .toEqual({ furnitureBaseVerify: false, nosingVerify: false });
    expect(runMoldingVerify(profile, run({ overrides: {
      furnitureBaseProfileId: 'fb4', furnitureBaseVerify: true,
    } }))).toEqual({ furnitureBaseVerify: true, nosingVerify: false });
  }
});

it.each([{
  id: 'nz1', name: 'Chamfer nosing', kind: 'nosing',
  geometry: {
    units: 'in', points: { a: [0, 0], b: [0.25, 0], c: [0.5, -0.25], d: [0.5, -1.5], e: [0, -1.5] },
    loops: [{ id: 'L1', closed: true, segs: ['a', 'b', 'c', 'd', 'e'].map((from, i, ids) => ({
      type: 'line', from, to: ids[(i + 1) % ids.length],
    })) }],
  },
  drawnPoints: { elevation: ['c'] },
}])('resolves nosing verification at the level setting its pick, including None (DT7)', (nz1) => {
  const settings = { ...DEFAULT_SETTINGS, sectionProfiles: [nz1] };
  const currentRoom = room({ profile: { nosingProfileId: 'nz1', nosingVerify: true } });
  expect(resolveProfile(settings, currentRoom).nosingVerify).toBe(true);
  expect(resolveProfile(settings, currentRoom, wall({ profile: { nosingProfileId: null } })).nosingVerify)
    .toBe(false);
  expect(runMoldingVerify({ nosingVerify: false }, run({
    overrides: { nosingProfileId: null, nosingVerify: true },
  }))).toEqual({ furnitureBaseVerify: false, nosingVerify: true });
  expect(runMoldingVerify({ nosingVerify: true }, run({ overrides: {} })))
    .toEqual({ furnitureBaseVerify: false, nosingVerify: true });
});
