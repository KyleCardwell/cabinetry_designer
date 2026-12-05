import { describe, expect, it } from 'vitest';
import { run as sharedRun } from '../../../test/builders.js';
import { CABINET_TYPE_IDS, DEFAULT_SETTINGS } from '../constants.js';
import {
  counterTop,
  crownOverlap,
  moldingStack,
  resolveProfile,
  resolveVertical,
} from '../profile.js';

const room = { profile: { ...DEFAULT_SETTINGS.defaultProfile } };
const wall = { profile: {}, height: 96 };

describe('height profiles', () => {
  it('computes the molding stack and default box top', () => {
    const profile = resolveProfile(DEFAULT_SETTINGS, room, wall);
    expect(moldingStack(profile)).toBe(6);
    expect(moldingStack({
      ...profile,
      topMoldHeight: 3,
      crownHeight: 6,
      crownStackHeight: 6,
    })).toBe(6);
    expect(crownOverlap({
      ...profile,
      topMoldHeight: 3,
      crownHeight: 6,
      crownStackHeight: 6,
    })).toBe(3);
    expect(profile.crownTop - moldingStack(profile)).toBe(90);
    expect(counterTop(profile)).toBe(36);
  });

  it('reports a negative overlap as a gap between molding parts', () => {
    expect(crownOverlap({
      ...DEFAULT_SETTINGS.defaultProfile,
      topMoldHeight: 3,
      crownHeight: 4.5,
      crownStackHeight: 9,
    })).toBe(-1.5);
  });

  it('resolves default auto heights and ceiling warnings', () => {
    const profile = resolveProfile(DEFAULT_SETTINGS, room, wall);
    expect(resolveVertical(sharedRun({ cabinetTypeId: CABINET_TYPE_IDS.BASE, heightMode: 'auto' }), profile, [], wall)).toMatchObject({
      z: 4,
      height: 30.5,
      warnings: [],
      errors: [],
    });
    expect(resolveVertical(sharedRun({ cabinetTypeId: CABINET_TYPE_IDS.TALL, heightMode: 'auto' }), profile, [], wall)).toMatchObject({
      z: 4,
      height: 86,
      warnings: [],
    });
    expect(resolveVertical(sharedRun({ cabinetTypeId: CABINET_TYPE_IDS.UPPER, heightMode: 'auto' }), profile, [], wall)).toMatchObject({
      z: 54,
      height: 36,
      warnings: [],
    });
    expect(resolveVertical(
      sharedRun({ cabinetTypeId: CABINET_TYPE_IDS.UPPER, heightMode: 'auto' }),
      profile,
      [],
      { height: 95 },
    ).warnings).toContainEqual({ code: 'crown-above-ceiling' });
  });

  it('honors base countertop and upper-clearance overrides', () => {
    const profile = resolveProfile(DEFAULT_SETTINGS, room, wall);
    const base = sharedRun({ cabinetTypeId: CABINET_TYPE_IDS.BASE, heightMode: 'auto', overrides: { countertopThickness: 3 } });
    expect(resolveVertical(sharedRun({ cabinetTypeId: CABINET_TYPE_IDS.UPPER, heightMode: 'auto' }), profile, [base], wall)).toMatchObject({
      z: 55.5,
      height: 34.5,
    });
    expect(resolveVertical(sharedRun({ cabinetTypeId: CABINET_TYPE_IDS.UPPER, heightMode: 'auto', overrides: { upperClearance: 20 } }), profile, [], wall)).toMatchObject({ z: 56, height: 34 });
  });

  it('uses the tallest overlapping counter and warns for mixed heights', () => {
    const profile = resolveProfile(DEFAULT_SETTINGS, room, wall);
    const bases = [
      sharedRun({ cabinetTypeId: CABINET_TYPE_IDS.BASE, heightMode: 'auto', id: 'base-a' }),
      sharedRun({
        cabinetTypeId: CABINET_TYPE_IDS.BASE, heightMode: 'auto', id: 'base-b',
        overrides: { countertopThickness: 3 },
      }),
    ];
    const result = resolveVertical(sharedRun({ cabinetTypeId: CABINET_TYPE_IDS.UPPER, heightMode: 'auto' }), profile, bases, wall);
    expect(result).toMatchObject({ z: 55.5, height: 34.5 });
    expect(result.warnings).toContainEqual({ code: 'mixed-counter-heights' });
  });

  it('reports no room for an upper box under a low crown top', () => {
    const profile = resolveProfile(
      DEFAULT_SETTINGS,
      { profile: { ...DEFAULT_SETTINGS.defaultProfile, crownTop: 60 } },
      wall,
    );
    expect(resolveVertical(sharedRun({ cabinetTypeId: CABINET_TYPE_IDS.UPPER, heightMode: 'auto' }), profile, [], wall).errors)
      .toContainEqual({ code: 'no-room-for-box' });
  });
});
