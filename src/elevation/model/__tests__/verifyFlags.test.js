import { expect, it } from 'vitest';
import { room, run, wall } from '../../../test/builders.js';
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
      .toEqual({ furnitureBaseVerify: false });
    expect(runMoldingVerify(profile, run({ overrides: {
      furnitureBaseProfileId: 'fb4', furnitureBaseVerify: true,
    } }))).toEqual({ furnitureBaseVerify: true });
  }
});
