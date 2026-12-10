import { describe, expect, it } from 'vitest';
import { DEFAULT_DOOR_STYLE } from '../doorStyles.js';
import { profileBaseGhost, profileDoorGhost, profileMidGhost } from '../profileGhost.js';
import { PROFILE_KINDS, isProfileGeometry } from '../sectionProfiles.js';

const line = (from, to) => ({ type: 'line', from, to });

describe('Step 531 square panel joint', () => {
  const style = {
    ...DEFAULT_DOOR_STYLE, stiles: { left: 1.5, right: 1.5 }, panel: { type: 'flat', thickness: 0.625 },
  };

  it('matches anchor 1: a flush-back panel with a square shoulder at the opening and no arc', () => {
    const ghost = profileDoorGhost('door_outside', style, 'square');
    expect(ghost).toEqual({
      units: 'in',
      points: {
        s1: [0, 0], s2: [1.5, 0], s3: [1.5, -0.1875], s4: [1, -0.1875],
        s5: [1, -0.4375], s6: [1.5, -0.4375], s7: [1.5, -0.8125], s8: [0, -0.8125],
        p1: [1, -0.1875], p2: [4.5, -0.1875], p3: [4.5, -0.8125],
        p4: [1.5, -0.8125], p5: [1.5, -0.4375], p6: [1, -0.4375],
      },
      loops: [
        { id: 'stile', closed: true, segs: [
          line('s1', 's2'), line('s2', 's3'), line('s3', 's4'), line('s4', 's5'),
          line('s5', 's6'), line('s6', 's7'), line('s7', 's8'), line('s8', 's1'),
        ] },
        { id: 'panel', closed: true, segs: [
          line('p1', 'p2'), line('p2', 'p3'), line('p3', 'p4'),
          line('p4', 'p5'), line('p5', 'p6'), line('p6', 'p1'),
        ] },
      ],
    });
    expect(isProfileGeometry(ghost)).toBe(true);
    for (const kind of ['door_inside', 'door_panel', 'applied_molding']) {
      const shifted = profileDoorGhost(kind, style, 'square');
      expect(shifted.points).toEqual(Object.fromEntries(Object.entries(ghost.points)
        .map(([id, [x, y]]) => [id, [x - 1.5, y]])));
      expect(shifted.loops).toEqual(ghost.loops);
      expect(isProfileGeometry(shifted)).toBe(true);
    }
  });

  it('matches anchor 2: a 5/8" stile uses a 1/4" tongue-in, switching to 1/2" at 3/4"', () => {
    const narrow = { ...style, stiles: { left: 0.625, right: 1.5 } };
    const ghost = profileDoorGhost('door_outside', narrow, 'square');
    expect(ghost.points).toMatchObject({
      s4: [0.375, -0.1875], p1: [0.375, -0.1875],
      s5: [0.375, -0.4375], p6: [0.375, -0.4375], s2: [0.625, 0], p2: [3.625, -0.1875],
    });
    expect(isProfileGeometry(ghost)).toBe(true);
    for (const [left, x] of [[0.749, 0.499], [0.75, 0.25]]) {
      expect(profileDoorGhost('door_outside', { ...style, stiles: { left, right: 1.5 } }, 'square').points.s4)
        .toEqual([x, -0.1875]);
    }
  });

  it('matches anchor 3: rejects stiles no wider than their tongue-in', () => {
    for (const left of [0, 0.125, 0.25]) {
      expect(profileDoorGhost('door_outside', { ...style, stiles: { left, right: 1.5 } }, 'square')).toBeNull();
    }
    expect(profileDoorGhost('door_outside', { ...style, stiles: { left: 0.250001, right: 1.5 } }, 'square'))
      .not.toBeNull();
  });

  it('matches anchor 4: retains the default curved joint and the thin-panel rabbet', () => {
    const curved = profileDoorGhost('door_outside', DEFAULT_DOOR_STYLE);
    expect(profileDoorGhost('door_outside', DEFAULT_DOOR_STYLE, 'curved')).toEqual(curved);
    expect(curved.loops[1].segs[3]).toEqual({
      type: 'arc', from: 'p4', to: 'p5', center: [3.25, -0.96875], ccw: true,
    });
    for (const thickness of [0.125, 0.25]) {
      const thin = { ...style, panel: { ...style.panel, thickness } };
      const rabbet = profileDoorGhost('door_outside', thin, 'square');
      expect(rabbet).toEqual(profileDoorGhost('door_outside', thin));
      expect(rabbet.points.s5).toEqual([1, -0.8125]);
      expect(isProfileGeometry(rabbet)).toBe(true);
    }
  });
});

describe('Step 491.2 furniture base board ghost', () => {
  it('anchors the 13/16" × 4" board at its top-front corner', () => {
    const ghost = profileBaseGhost({ proud: 0.8125, height: 4 });
    expect(ghost).toEqual({
      units: 'in',
      points: { b1: [-0.8125, 0], b2: [0, 0], b3: [0, -4], b4: [-0.8125, -4] },
      loops: [{ id: 'board', closed: true, segs: [
        line('b1', 'b2'), line('b2', 'b3'), line('b3', 'b4'), line('b4', 'b1'),
      ] }],
    });
    expect(isProfileGeometry(ghost)).toBe(true);
    expect(Object.values(profileBaseGhost({ proud: 1.25, height: 6 }).points))
      .toEqual([[-1.25, 0], [0, 0], [0, -6], [-1.25, -6]]);
  });

  it('rejects zero proud and any missing, nonfinite or nonpositive board dimension', () => {
    expect(profileBaseGhost({ proud: 0, height: 4 })).toBeNull();
    for (const value of [undefined, null, NaN, Infinity, -Infinity, '4', -1, 0]) {
      expect(profileBaseGhost({ proud: value, height: 4 })).toBeNull();
      expect(profileBaseGhost({ proud: 0.8125, height: value })).toBeNull();
    }
  });
});

describe('SPEC-48.2 the door ghost and what 0, 0 means', () => {
  it('draws the stile and 3" of panel with the panel opening at 0, 0 for inside, panel and applied kinds', () => {
    const ghost = profileDoorGhost('door_inside', DEFAULT_DOOR_STYLE);
    expect(ghost).toEqual({
      units: 'in',
      points: {
        s1: [-3, 0], s2: [0, 0], s3: [0, -0.3125], s4: [-0.5, -0.3125],
        s5: [-0.5, -0.5625], s6: [0, -0.5625], s7: [0, -0.8125], s8: [-3, -0.8125],
        p1: [-0.5, -0.3125], p2: [3, -0.3125], p3: [3, -0.8125], p4: [0.625, -0.8125],
        p5: [0.25, -0.5625], p6: [-0.5, -0.5625],
      },
      loops: [
        {
          id: 'stile',
          closed: true,
          segs: [
            line('s1', 's2'), line('s2', 's3'), line('s3', 's4'), line('s4', 's5'),
            line('s5', 's6'), line('s6', 's7'), line('s7', 's8'), line('s8', 's1'),
          ],
        },
        {
          id: 'panel',
          closed: true,
          segs: [
            line('p1', 'p2'), line('p2', 'p3'), line('p3', 'p4'),
            { type: 'arc', from: 'p4', to: 'p5', center: [0.25, -0.96875], ccw: true },
            line('p5', 'p6'), line('p6', 'p1'),
          ],
        },
      ],
    });
    expect(isProfileGeometry(ghost)).toBe(true);
    expect([profileDoorGhost('door_panel', DEFAULT_DOOR_STYLE), profileDoorGhost('applied_molding', DEFAULT_DOOR_STYLE)])
      .toEqual([ghost, ghost]);
  });

  it('puts the door\'s outside edge at 0, 0 for an outside edge, follows thickness and stile, and has no ghost otherwise', () => {
    const outside = profileDoorGhost('door_outside', DEFAULT_DOOR_STYLE);
    expect([outside.points.s1, outside.points.s2, outside.points.p2, outside.points.p4, outside.loops[1].segs[3].center])
      .toEqual([[0, 0], [3, 0], [6, -0.3125], [3.625, -0.8125], [3.25, -0.96875]]);
    expect(isProfileGeometry(outside)).toBe(true);
    const thick = profileDoorGhost('door_inside', { ...DEFAULT_DOOR_STYLE, thickness: 1, stiles: { left: 2.5, right: 2.5 } });
    expect([
      thick.points.s1, thick.points.s3, thick.points.s5, thick.points.s8, thick.points.p3, thick.points.p5,
      thick.loops[1].segs[3].center,
    ]).toEqual([[-2.5, 0], [0, -0.5], [-0.5, -0.75], [-2.5, -1], [3, -1], [0.25, -0.75], [0.25, -1.15625]]);
    expect(isProfileGeometry(thick)).toBe(true);
    expect([
      profileDoorGhost('crown', DEFAULT_DOOR_STYLE),
      profileDoorGhost('other', DEFAULT_DOOR_STYLE),
      profileDoorGhost('toString', DEFAULT_DOOR_STYLE),
      profileDoorGhost('door_inside', { ...DEFAULT_DOOR_STYLE, thickness: 0.5 }),
      profileDoorGhost('door_inside', { ...DEFAULT_DOOR_STYLE, stiles: { left: 0.5, right: 3 } }),
      profileDoorGhost('door_inside', null),
    ]).toEqual([null, null, null, null, null, null]);
  });

  it('says what 0, 0 means for each kind', () => {
    expect(Object.fromEntries(Object.entries(PROFILE_KINDS).map(([kind, { origin }]) => [kind, origin]))).toEqual({
      door_outside: "the door's outside edge, at the front face",
      door_inside: 'the edge of the panel opening, at the front face',
      door_panel: 'the edge of the panel opening, at the front face',
      applied_molding: 'the line the molding is applied along, at the front face',
      crown: "its back, at its top (placed on the top mold's face, at the top of crown line)",
      top_mold: 'its front face, at its bottom (placed at the box top, past the faces by the top mold overhang)',
      light_rail: 'its front face, at its top (hung under the box, its front at the box front or the face fronts)',
      furniture_base: 'its front face, at its top (placed at the top of the base, proud of the faces)',
      base_cutout: "where the cutout leaves the floor; x toward the cutout's center, y up",
      toe_kick: "the toe kick's face, at the floor",
      nosing: "the top's front edge, at its top surface (its back edge sits on the faces, plus any front overhang)",
      other: null,
    });
  });
});

describe('SPEC-50.1 panel thickness drives the door ghost', () => {
  const ghostFor = (thickness) => profileDoorGhost('door_outside', {
    ...DEFAULT_DOOR_STYLE, panel: { type: 'flat', thickness },
  });

  it('anchors a 3/4" panel in a 1" door to the back and uses a 25/64" radius', () => {
    const ghost = profileDoorGhost('door_outside', {
      ...DEFAULT_DOOR_STYLE, thickness: 1, panel: { type: 'flat', thickness: 0.75 },
    });
    expect(ghost.points).toMatchObject({
      s3: [3, -0.25], s4: [2.5, -0.25], s5: [2.5, -0.5], s6: [3, -0.5], s7: [3, -1],
      p4: [3.625, -1], p5: [3.25, -0.5],
    });
    expect(ghost.loops[1].segs[3]).toEqual({
      type: 'arc', from: 'p4', to: 'p5', center: [3.25, -0.890625], ccw: true,
    });
    expect(isProfileGeometry(ghost)).toBe(true);
  });

  it('uses a 5/8" radius for a 3/8" panel', () => {
    const ghost = ghostFor(0.375);
    expect(ghost.points).toMatchObject({ s3: [3, -0.4375], s5: [2.5, -0.6875], p3: [6, -0.8125] });
    expect(ghost.loops[1].segs[3].center).toEqual([3.25, -1.3125]);
    expect(isProfileGeometry(ghost)).toBe(true);
  });

  it('rabbets the stile and makes a plain rectangle for panels at most 1/4" thick', () => {
    const ghost = ghostFor(0.25);
    expect(ghost).toEqual({
      units: 'in',
      points: {
        s1: [0, 0], s2: [3, 0], s3: [3, -0.5625], s4: [2.5, -0.5625],
        s5: [2.5, -0.8125], s8: [0, -0.8125],
        p1: [2.5, -0.5625], p2: [6, -0.5625], p3: [6, -0.8125], p6: [2.5, -0.8125],
      },
      loops: [
        { id: 'stile', closed: true, segs: [
          line('s1', 's2'), line('s2', 's3'), line('s3', 's4'), line('s4', 's5'), line('s5', 's8'), line('s8', 's1'),
        ] },
        { id: 'panel', closed: true, segs: [
          line('p1', 'p2'), line('p2', 'p3'), line('p3', 'p6'), line('p6', 'p1'),
        ] },
      ],
    });
    for (const thickness of [0.125, 0.25, 0.250001]) {
      const rabbet = ghostFor(thickness);
      expect(isProfileGeometry(rabbet)).toBe(true);
      expect(rabbet.points.s5).toEqual([2.5, -0.8125]);
      expect(rabbet.points.p6).toEqual([2.5, -0.8125]);
      expect(rabbet.loops.flatMap(({ segs }) => segs).every(({ type }) => type === 'line')).toBe(true);
    }
    expect(ghostFor(0.250002).loops[1].segs.some(({ type }) => type === 'arc')).toBe(true);
  });

  it('rejects missing, nonfinite, nonpositive and full-depth panels, including the EPS boundaries', () => {
    for (const thickness of [undefined, null, NaN, Infinity, '0.5', -0.25, 0, 0.000001, 0.812499, 0.8125, 1]) {
      expect(ghostFor(thickness)).toBeNull();
    }
    expect(profileDoorGhost('door_outside', { ...DEFAULT_DOOR_STYLE, panel: undefined })).toBeNull();
    expect(ghostFor(0.812498)).not.toBeNull();
    expect(ghostFor(0.000002)).not.toBeNull();
  });
});


describe('mid ghost (MR6a)', () => {
  it('merges curved, square and rabbet stiles and mirrors the panel geometry', () => {
    for (const joint of ['curved', 'square']) {
      for (const thickness of [0.25, 0.5]) {
        const style = { ...DEFAULT_DOOR_STYLE, thickness: 0.75, panel: { thickness } };
        const half = profileDoorGhost('door_outside', { ...style, stiles: { left: 1.5 } }, joint);
        const ghost = profileMidGhost(style, 3, joint);
        expect(ghost.loops.map(({ id }) => id)).toEqual(['stile', 'panel', 'panel-left']);
        expect(isProfileGeometry(ghost)).toBe(true);
        expect(ghost.loops[1]).toEqual(half.loops[1]);
        for (const [id, [x, y]] of Object.entries(half.points).filter(([id]) => id.startsWith('p'))) {
          expect(ghost.points[id]).toEqual([x, y]);
          expect(ghost.points[`l_${id}`]).toEqual([-x, y]);
        }
        for (const loop of ghost.loops) {
          loop.segs.forEach((segment, index) => expect(segment.to).toBe(loop.segs[(index + 1) % loop.segs.length].from));
        }
        const arc = ghost.loops[2].segs.find(({ type }) => type === 'arc');
        if (joint === 'curved' && thickness > 0.25) {
          expect(arc).toMatchObject({ center: [-1.75, -0.90625], ccw: false });
        } else expect(arc).toBeUndefined();
      }
    }
  });

  it('returns null for invalid widths or a null half ghost, and honors narrow square tongues', () => {
    for (const width of [undefined, NaN, Infinity, '3', -3, 0, 1]) {
      expect(profileMidGhost(DEFAULT_DOOR_STYLE, width)).toBeNull();
    }
    expect(profileMidGhost(null, 3)).toBeNull();
    expect(profileMidGhost({ ...DEFAULT_DOOR_STYLE, panel: { thickness: 0 } }, 3)).toBeNull();
    expect(profileMidGhost(DEFAULT_DOOR_STYLE, 0.5, 'square')).toBeNull();
    expect(profileMidGhost(DEFAULT_DOOR_STYLE, 1.25, 'square').points.s4).toEqual([0.375, -0.3125]);
  });
});
