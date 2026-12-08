import { expect, it } from 'vitest';
import { room, run, wall, auto } from '../../../test/builders.js';
import { CABINET_TYPE_IDS, DEFAULT_SETTINGS } from '../constants.js';
import { toDrawingPayload } from '../drawingPayload.js';
import { elevationCallouts, runCallouts } from '../elevationCallouts.js';
import { leaderArcPoints } from '../leaderArc.js';
import { syncRoom } from '../room.js';

it.each([{ settings: DEFAULT_SETTINGS }])(
  'places rail callouts below bottom parts and wood top callouts above the widest top (DT7)', ({ settings }) => {
    const points = leaderArcPoints([0, 0], [0, 4]);
    expect(points).toHaveLength(13);
    expect([points[0], points[6], points[12]]).toEqual([[0, 0], [0.6, 2], [0, 4]]);
    expect(leaderArcPoints([0, 0], [0, 4], 0)).toEqual([[0, 0], [0, 4]]);
    expect(leaderArcPoints([1, 2], [1, 2])).toEqual([[1, 2], [1, 2]]);

    const rail = { kind: 'light_rail', x: 0, z: 52.5, width: 60, height: 1.5 };
    const trough = { kind: 'light_trough', x: 10, z: 51, width: 8, height: 3 };
    const top = { kind: 'countertop', x: 0, z: 34.5, width: 60, height: 1.5 };
    const railCallout = { text: 'LIGHT RAIL', x: 30, z: 46.875,
      leader: { x1: 30, z1: 48.75, x2: 33, z2: 53.25 } };
    const topCallout = { text: 'WOOD TOP', x: 30, z: 41.625,
      leader: { x1: 30, z1: 39.75, x2: 33, z2: 35.25 } };
    for (const [parts, options, expected] of [
      [[rail], {}, [railCallout]],
      [[top], { woodTop: true }, [topCallout]],
      [[top], {}, []],
      [[top, { kind: 'countertop', x: 60, z: 34.5, width: 12, height: 1.5 }],
        { woodTop: true }, [topCallout]],
      [[rail, top], { woodTop: true }, [railCallout, topCallout]],
      [[rail, { kind: 'corbels', x: 0, z: 46.5, width: 60, height: 6 }], {},
        [{ text: 'LIGHT RAIL', x: 30, z: 40.875,
          leader: { x1: 30, z1: 42.75, x2: 33, z2: 53.25 } }]],
      [[trough], {}, [{ text: 'LIGHT TROUGH', x: 14, z: 45.375,
        leader: { x1: 14, z1: 47.25, x2: 17, z2: 52.5 } }]],
      [[{ kind: 'panel', x: 0, z: 52.5, width: 60, height: 1.5 }], {}, []],
      [[], {}, []],
    ]) expect(runCallouts(parts, settings, options)).toEqual(expected);

    expect(elevationCallouts([
      { ...trough, runId: 'trough' },
      { ...trough, runId: 'rail' },
      { ...rail, runId: 'rail', behind: true },
      { kind: 'cabinet', runId: 'rail', z: 0 },
    ], settings)).toEqual([
      { runId: 'trough', text: 'LIGHT TROUGH', x: 14, z: 45.375,
        leader: { x1: 14, z1: 47.25, x2: 17, z2: 52.5 } },
      { runId: 'rail', text: 'LIGHT RAIL', x: 30, z: 45.375,
        leader: { x1: 30, z1: 47.25, x2: 33, z2: 53.25 } },
    ]);
  },
);

it('exports run callouts on single and combined elevations and omits empty callouts (DT5.1)', () => {
  const settings = DEFAULT_SETTINGS;
  const upper = run({
    id: 'upper', cabinetTypeId: CABINET_TYPE_IDS.UPPER, x: 12, width: 60,
    z: 54, height: 36, depth: 12,
    ends: { left: { type: 'none' }, right: { type: 'none' } },
    items: [auto('cab-upper')],
    bottom: [{ id: 'lr', kind: 'light_rail', doors: 'cover', front: 'box' }],
  });
  const design = syncRoom(room({
    wallOrder: ['A', 'B'],
    walls: [
      wall({ id: 'A', x1: 0, x2: 100 }),
      wall({ id: 'B', x1: 100, x2: 200, runs: [upper] }),
    ],
  }), settings);
  const expected = { runId: 'upper', text: 'LIGHT RAIL', x: 42, z: 46.875,
    leader: { x1: 42, z1: 48.75, x2: 45, z2: 53.25 } };
  const single = toDrawingPayload(design, settings).elevations.find(({ wallId }) => wallId === 'B');
  expect(single.callouts).toEqual([expected]);
  const combined = toDrawingPayload({ ...design,
    combinedElevations: [{ id: 'group', on: true, faces: ['A', 'B'] }],
  }, settings).elevations.find(({ faces }) => faces);
  expect(combined.callouts).toEqual([{ ...expected, x: 142,
    leader: { ...expected.leader, x1: 142, x2: 145 } }]);

  const withoutRail = syncRoom({ ...design,
    walls: design.walls.map((entry) => ({ ...entry,
      runs: entry.runs.map((entry) => ({ ...entry, bottom: [] })),
    })),
  }, settings);
  expect(toDrawingPayload(withoutRail, settings).elevations.every((entry) => !('callouts' in entry))).toBe(true);
  expect(toDrawingPayload({ ...withoutRail,
    combinedElevations: [{ id: 'group', on: true, faces: ['A', 'B'] }],
  }, settings).elevations[0]).not.toHaveProperty('callouts');
});

it('exports WOOD TOP callouts for wood tops and omits callouts for stone tops (DT7)', () => {
  const settings = DEFAULT_SETTINGS;
  for (const top of ['wood', 'stone']) {
    const base = run({
      id: 'base', width: 60, autoCount: false, top,
      items: [{ ...auto('front'), face: { type: 'door', size: null } }],
    });
    const design = syncRoom(room({ walls: [wall({ runs: [base] })] }), settings);
    const elevation = toDrawingPayload(design, settings).elevations[0];
    if (top === 'wood') {
      const parts = elevation.parts.filter(({ kind, runId }) => kind === 'countertop' && runId === base.id);
      expect(parts.length).toBeGreaterThan(0);
      expect(elevation.callouts).toEqual(runCallouts(parts, settings, { woodTop: true })
        .map((callout) => ({ runId: base.id, ...callout })));
      expect(elevation.callouts).toHaveLength(1);
      expect(elevation.callouts[0].text).toBe('WOOD TOP');
    } else {
      expect(elevation).not.toHaveProperty('callouts');
    }
  }
});
