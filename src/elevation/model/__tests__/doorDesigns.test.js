import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../constants.js';
import { DESIGN_SLOTS, SEEDED_DESIGN_IDS, isDoorDesign, isDoorDesignList, migrateDoorDesign } from '../doorDesigns.js';
import { DEFAULT_DOOR_STYLE, DOOR_DESIGNS, teamDoorStyle } from '../doorStyles.js';

const ARCHED = {
  id: 'd-114',
  code: '114',
  vendor: 'Stillwater',
  description: 'Arched top rail',
  construction: 'five_piece',
  slabCore: null,
  panelJoint: 'curved',
  defaults: {},
  topRail: { shape: 'arch' },
  bottomRail: { shape: 'flat' },
  slots: ['outside', 'inside', 'panel', 'applied'],
  profileNames: { outside: 'Square', inside: 'Square', flatPanel: 'Flat' },
};
const withDesign = (id, patch) => DOOR_DESIGNS.map((design) => (design.id === id ? { ...design, ...patch } : design));

describe('SPEC-46.3 the team\'s door designs and default door style live in settings', () => {
  it('starts the settings with the seeded designs and the standard style, and no doorThickness', () => {
    expect(DEFAULT_SETTINGS.doorDesigns).toBe(DOOR_DESIGNS);
    expect(DEFAULT_SETTINGS.teamDoorStyle).toBe(DEFAULT_DOOR_STYLE);
    expect('doorThickness' in DEFAULT_SETTINGS).toBe(false);
    expect(SEEDED_DESIGN_IDS).toEqual(['five-piece-square', 'slab', 'slab-mdf']);
    expect(DESIGN_SLOTS).toEqual({
      five_piece: ['outside', 'inside', 'panel', 'applied'],
      slab: ['outside', 'applied'],
    });
    expect([DOOR_DESIGNS.every((design) => isDoorDesign(design)), isDoorDesignList(DOOR_DESIGNS)]).toEqual([true, true]);
  });

  it('reads the team default style from settings', () => {
    const thick = { ...DEFAULT_DOOR_STYLE, thickness: 1 };
    expect([teamDoorStyle({ teamDoorStyle: thick }), teamDoorStyle({}), teamDoorStyle(undefined)])
      .toEqual([thick, DEFAULT_DOOR_STYLE, DEFAULT_DOOR_STYLE]);
    expect(teamDoorStyle({ teamDoorStyle: thick })).toBe(thick);
  });

  it('accepts a design with a code, an optional vendor, its construction\'s slots and known rail shapes', () => {
    expect([
      isDoorDesign(ARCHED),
      isDoorDesign({ ...ARCHED, vendor: null, description: '' }),
      isDoorDesign({ ...ARCHED, construction: 'slab', slabCore: 'mdf', panelJoint: null, slots: ['outside', 'applied'], profileNames: { outside: 'Square' } }),
      isDoorDesign({ ...ARCHED, code: '' }),
      isDoorDesign({ ...ARCHED, code: ' 114' }),
      isDoorDesign({ ...ARCHED, vendor: '' }),
      isDoorDesign({ ...ARCHED, vendor: 'Stillwater ' }),
      isDoorDesign({ ...ARCHED, description: null }),
      isDoorDesign({ ...ARCHED, construction: 'glass' }),
      isDoorDesign({ ...ARCHED, topRail: { shape: 'round' } }),
      isDoorDesign({ ...ARCHED, bottomRail: {} }),
      isDoorDesign({ ...ARCHED, slots: ['outside'] }),
      isDoorDesign({ ...ARCHED, color: 'red' }),
      isDoorDesign({ ...ARCHED, id: '' }),
      isDoorDesign(null),
    ]).toEqual([true, true, true, false, false, false, false, false, false, false, false, false, false, false, false]);
  });

  it('accepts a list with unique ids and codes that keeps the seeded designs\' construction and rails', () => {
    expect([
      isDoorDesignList([...DOOR_DESIGNS, ARCHED]),
      isDoorDesignList(withDesign('slab', { code: 'SL', vendor: 'Shop', description: 'Flat slab' })),
      isDoorDesignList(DOOR_DESIGNS.slice(1)),
      isDoorDesignList([...DOOR_DESIGNS, { ...ARCHED, id: 'slab' }]),
      isDoorDesignList([...DOOR_DESIGNS, { ...ARCHED, code: 'slab' }]),
      isDoorDesignList(withDesign('slab', { construction: 'five_piece', slots: DESIGN_SLOTS.five_piece })),
      isDoorDesignList(withDesign('five-piece-square', { topRail: { shape: 'arch' } })),
      isDoorDesignList(undefined),
      isDoorDesignList({}),
    ]).toEqual([true, true, false, false, false, false, false, false, false]);
  });
});


describe('Step 527 door design migration and shape', () => {

  it('validates core/joint exclusivity and strict positive design defaults', () => {
    for (const design of [
      { ...ARCHED, construction: 'slab_applied' },
      { ...ARCHED, slabCore: 'mdf' },
      { ...DOOR_DESIGNS[1], slabCore: null },
      { ...DOOR_DESIGNS[1], slabCore: 'plywood' },
      { ...DOOR_DESIGNS[1], panelJoint: 'curved' },
      { ...ARCHED, panelJoint: null },
      { ...ARCHED, panelJoint: 'other' },
      ...[undefined, null, { outside: 'Square', inside: 'Square' },
        { ...ARCHED.profileNames, outside: '' }, { ...ARCHED.profileNames, inside: ' Square' },
        { ...ARCHED.profileNames, flatPanel: 'Flat ' }, { ...ARCHED.profileNames, outside: 'x'.repeat(41) },
        { ...ARCHED.profileNames, outside: 1 }, { ...ARCHED.profileNames, extra: 'name' }]
        .map((profileNames) => ({ ...ARCHED, profileNames })),
      { ...DOOR_DESIGNS[1], profileNames: { outside: 'Square', inside: 'Square' } },
      ...[{ foo: 1 }, { thickness: 0 }, { thickness: -1 }, { thickness: Infinity }, { thickness: NaN }, { thickness: '1' }, null, []]
        .map((defaults) => ({ ...ARCHED, defaults })),
    ]) expect(isDoorDesign(design)).toBe(false);
    expect(isDoorDesign({ ...ARCHED, panelJoint: 'square', defaults: { thickness: 1, stileWidth: 2, panelThickness: 0.5, slabBelow: 4 } })).toBe(true);
    expect(isDoorDesignList(withDesign('slab', { slabCore: 'mdf' }))).toBe(false);
  });
});

it.each([
  { construction: 'five_piece', seed: DOOR_DESIGNS[0],
    expected: { outside: 'Square', inside: 'Square', flatPanel: 'Flat' } },
  { construction: 'slab', seed: DOOR_DESIGNS[1], expected: { outside: 'Square', slab: 'Slab' } },
])('fills missing or invalid profile names for $construction designs (SL4.4)', ({ seed, expected }) => {
  const saved = structuredClone(seed);
  delete saved.profileNames;
  for (const design of [saved, { ...saved, profileNames: { outside: '' } }]) {
    const migrated = migrateDoorDesign(design);
    expect(migrated.profileNames).toEqual(expected);
    expect(isDoorDesign(migrated)).toBe(true);
  }
  const named = { ...saved, profileNames: { ...expected, outside: 'x'.repeat(40) } };
  expect(isDoorDesign(named)).toBe(true);
  expect(migrateDoorDesign(named)).toBe(named);
});

it('validates optional slab face names as trimmed nonempty strings up to 40 characters (DT8.2)', () => {
  for (const [profileNames, valid] of [
    [{ outside: 'Square' }, true],
    [{ outside: 'Square', slab: 'S1' }, true],
    [{ outside: 'Square', slab: 'x'.repeat(40) }, true],
    [{ outside: 'Square', slab: '' }, false],
    [{ outside: 'Square', slab: ' Slab' }, false],
    [{ outside: 'Square', slab: 'Slab ' }, false],
    [{ outside: 'Square', slab: 'x'.repeat(41) }, false],
    [{ outside: 'Square', slab: null }, false],
    [{ outside: 'Square', slab: 1 }, false],
  ]) expect(isDoorDesign({ ...DOOR_DESIGNS[1], profileNames })).toBe(valid);
});
