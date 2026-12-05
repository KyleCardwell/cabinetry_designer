import { describe, expect, it } from 'vitest';
import { auto, room as testRoom, run as testRun, wall as testWall } from '../../../test/builders.js';
import { CABINET_TYPE_IDS, DEFAULT_PREFS, DEFAULT_SETTINGS } from '../constants.js';
import { landingProjection, landWallEnd } from '../landings.js';
import {
  describeAnchor,
  roomDiagnostics,
  stretchRun,
  syncRoom,
} from '../room.js';
import { createRun } from '../runDefaults.js';
import { boxTopOf, resolveProfile } from '../profile.js';
import {
  createSoffit,
  governingSoffit,
  resolveSoffitSpan,
  runMolding,
  soffitFlushSides,
  soffitMoldingDrop,
  soffitSeams,
  validateSoffitPlacement,
} from '../soffits.js';
import { wallSideView } from '../wallSides.js';

const wallById = (room, id) => room.walls.find((wall) => wall.id === id);

function alcove() {
  let room = testRoom({ id: 'room', name: 'Room', profile: { ...DEFAULT_SETTINGS.defaultProfile }, walls: [
    testWall({ id: 'H', x1: 0, y1: 0, x2: 246, y2: 0, height: 108, thickness: 4.5 }),
    testWall({ id: 'W1', x1: 60, y1: 0, x2: 60, y2: 30, height: 108, thickness: 9 }),
    testWall({ id: 'W2', x1: 201, y1: 0, x2: 201, y2: 30, height: 108, thickness: 12 }),
  ] });
  room = landWallEnd(room, 'W1', 'start', { wallId: 'H', side: 'front', x: 60 });
  room = landWallEnd(room, 'W2', 'start', { wallId: 'H', side: 'front', x: 201 });
  return room;
}

const SF = (overrides = {}) => ({
  id: 'SF',
  wallSide: 'front',
  x: 40,
  width: 60,
  bottom: 84,
  depth: 14,
  molding: 'crown',
  anchors: { left: false, right: false },
  ...overrides,
});
const soffitWall = (runs = [], soffit = SF()) => testRoom({ id: 'room', name: 'Room', profile: { ...DEFAULT_SETTINGS.defaultProfile }, walls: [
  testWall({ id: 'S', x1: 0, y1: 0, x2: 144, y2: 0, height: 108, thickness: 4.5, soffits: [soffit], runs }),
] });
const runById = (room, id) => wallById(room, 'S').runs.find((run) => run.id === id);

describe('SPEC-19 soffit shape and helpers', () => {
  it('resolves soffit spans from wall ends and wing-wall faces', () => {
    const endRoom = soffitWall([], SF({
      anchors: {
        left: { to: 'end', offset: 20 },
        right: { to: 'end', offset: 20 },
      },
    }));
    const endWall = wallById(endRoom, 'S');
    expect(resolveSoffitSpan(endRoom, wallSideView(endWall, 'front'), endWall.soffits[0]))
      .toEqual({ x: 20, width: 104 });

    const room = alcove();
    const view = wallSideView(wallById(room, 'H'), 'front');
    const anchored = SF({
      anchors: {
        left: { to: 'wall', wallId: 'W1', offset: 0 },
        right: { to: 'wall', wallId: 'W2', offset: 0 },
      },
    });
    expect(resolveSoffitSpan(room, view, anchored)).toEqual({ x: 69, width: 120 });
    expect(resolveSoffitSpan(room, view, {
      ...anchored,
      anchors: { ...anchored.anchors, left: { ...anchored.anchors.left, offset: -4.5 } },
    })).toEqual({ x: 64.5, width: 124.5 });
  });

  it('creates a rounded soffit snapped to facing wing-wall faces', () => {
    const room = alcove();
    const wall = wallSideView(wallById(room, 'H'), 'front');
    const soffit = createSoffit(
      { x: 69.5, width: 119, bottomZ: 96.2 },
      { settings: { ...DEFAULT_SETTINGS, ...DEFAULT_PREFS }, room, wall },
    );

    expect({ ...soffit, id: 'x' }).toEqual({
      id: 'x',
      wallSide: 'front',
      x: 69.5,
      width: 119,
      bottom: 96,
      depth: 14,
      molding: 'crown',
      anchors: {
        left: { to: 'wall', wallId: 'W1', offset: 0 },
        right: { to: 'wall', wallId: 'W2', offset: 0 },
      },
    });
  });

  it('validates bounds and same-side overlap', () => {
    const room = soffitWall();
    const wall = wallById(room, 'S');
    expect(validateSoffitPlacement(wall, SF({ id: 'SG', x: 90, width: 20 })))
      .toEqual({ ok: false, reason: 'soffit-overlap' });
    expect(validateSoffitPlacement(wall, SF({ id: 'SG', x: 100, width: 20 })))
      .toEqual({ ok: true, reason: null });
    expect(validateSoffitPlacement(wall, SF({ id: 'SG', x: 110, bottom: 108 })))
      .toEqual({ ok: false, reason: 'out-of-bounds' });
    expect(validateSoffitPlacement(wall, SF({ id: 'SG', x: 90, wallSide: 'back' })))
      .toEqual({ ok: true, reason: null });
  });

  it('reports the molding drop for each soffit molding', () => {
    const profile = DEFAULT_SETTINGS.defaultProfile;
    expect(['crown', 'topMold', 'none'].map((molding) => (
      soffitMoldingDrop(molding, profile)
    ))).toEqual([6, 3, 0]);
  });
});

describe('SPEC-19 soffit resolution', () => {
  it('caps auto-height runs under each soffit molding', () => {
    for (const [molding, height] of [
      ['crown', 24],
      ['topMold', 27],
      ['none', 30],
    ]) {
      const room = syncRoom(soffitWall([
        testRun({
          id: 'U1', cabinetTypeId: CABINET_TYPE_IDS.UPPER, z: 54, height: 36, depth: 12, heightMode: 'auto',
          autoCount: false,
          ends: { left: { type: 'end_panel', width: null }, right: { type: 'end_panel', width: null } },
          items: [auto('U1-cabinet')], x: 40, width: 60,
        }),
      ], SF({ molding })), DEFAULT_SETTINGS);
      const run = runById(room, 'U1');
      expect({ z: run.z, height: run.height }).toEqual({ z: 54, height });
      expect(runMolding(wallById(room, 'S'), run)).toBe(molding);
    }
  });

  it('reports only partial or manual-height soffit conflicts', () => {
    const room = syncRoom(soffitWall([
      testRun({
        id: 'U1', cabinetTypeId: CABINET_TYPE_IDS.UPPER, z: 54, height: 36, depth: 12, heightMode: 'auto',
        autoCount: false,
        ends: { left: { type: 'end_panel', width: null }, right: { type: 'end_panel', width: null } },
        items: [auto('U1-cabinet')], x: 40, width: 60,
      }),
      testRun({
        id: 'U2', cabinetTypeId: CABINET_TYPE_IDS.UPPER, z: 54, height: 36, depth: 12, heightMode: 'auto',
        autoCount: false,
        ends: { left: { type: 'end_panel', width: null }, right: { type: 'end_panel', width: null } },
        items: [auto('U2-cabinet')], x: 100, width: 30,
      }),
      testRun({
        id: 'U3', cabinetTypeId: CABINET_TYPE_IDS.UPPER, z: 54, height: 36, depth: 12, heightMode: 'auto',
        autoCount: false,
        ends: { left: { type: 'end_panel', width: null }, right: { type: 'end_panel', width: null } },
        items: [auto('U3-cabinet')], x: 90, width: 30, wallSide: 'back',
      }),
      testRun({
        id: 'U4', cabinetTypeId: CABINET_TYPE_IDS.UPPER, z: 54, height: 36, depth: 12, heightMode: 'auto',
        autoCount: false,
        ends: { left: { type: 'end_panel', width: null }, right: { type: 'end_panel', width: null } },
        items: [auto('U4-cabinet')], x: 10, width: 40,
      }),
    ]), DEFAULT_SETTINGS);
    expect(['U1', 'U2', 'U3', 'U4'].map((id) => runById(room, id).height))
      .toEqual([24, 36, 36, 24]);

    const diagnostics = roomDiagnostics(room, DEFAULT_SETTINGS);
    for (const id of ['U1', 'U2', 'U3', 'U4']) {
      expect(diagnostics[id].warnings.filter((warning) => warning.code === 'soffit-conflict'))
        .toEqual([]);
    }

    const manual = soffitWall([
      testRun({
        id: 'M1', cabinetTypeId: CABINET_TYPE_IDS.UPPER, z: 54, height: 36, depth: 12, autoCount: false,
        ends: { left: { type: 'end_panel', width: null }, right: { type: 'end_panel', width: null } },
        items: [auto('M1-cabinet')], x: 50, width: 30, heightMode: 'manual',
      }),
    ]);
    expect(roomDiagnostics(manual, DEFAULT_SETTINGS).M1.warnings
      .filter((warning) => warning.code === 'soffit-conflict'))
      .toEqual([{ code: 'soffit-conflict', soffitId: 'SF' }]);
  });

  it('resolves and describes run anchors against soffit sides', () => {
    const settings = { ...DEFAULT_SETTINGS, runFlex: 0 }; // Anchor placement, independent of box rounding.
    const room = syncRoom(soffitWall([
      testRun({
        id: 'A1', cabinetTypeId: CABINET_TYPE_IDS.UPPER, width: 30, z: 54, height: 36, depth: 12,
        heightMode: 'auto', autoCount: false,
        ends: { left: { type: 'end_panel', width: null }, right: { type: 'end_panel', width: null } },
        items: [auto('A1-cabinet')], x: 105,
        anchors: {
          left: { to: 'soffit', soffitId: 'SF', offset: 0 },
          right: false,
        },
      }),
      testRun({
        id: 'A2', cabinetTypeId: CABINET_TYPE_IDS.UPPER, width: 30, z: 54, height: 36, depth: 12,
        heightMode: 'auto', autoCount: false,
        ends: { left: { type: 'end_panel', width: null }, right: { type: 'end_panel', width: null } },
        items: [auto('A2-cabinet')],
        anchors: {
          left: false,
          right: { to: 'soffit', soffitId: 'SF', offset: 0.5 },
        },
      }),
    ]), settings);
    const wall = wallById(room, 'S');
    expect(runById(room, 'A1').x).toBe(100);
    expect(runById(room, 'A2').x).toBe(9.5);
    expect(describeAnchor(room, wall, runById(room, 'A2'), 'right', settings))
      .toBe('Against soffit · 1/2" gap');
  });

  it('creates a run anchored beside a soffit with the contextual end type', () => {
    const create = (room) => {
      const synced = syncRoom(room, DEFAULT_SETTINGS);
      return createRun(
        { x: 100.5, width: 30, bottomZ: 54, topZ: 90 },
        {
          settings: { ...DEFAULT_SETTINGS, ...DEFAULT_PREFS },
          room: synced,
          wall: wallSideView(wallById(synced, 'S'), 'front'),
        },
      );
    };

    const exposed = create(soffitWall());
    expect(exposed.anchors).toEqual({
      left: { to: 'soffit', soffitId: 'SF', offset: 0 },
      right: false,
    });
    expect(exposed.ends.left).toEqual({ type: 'end_panel', width: null });

    const adjacent = create(soffitWall([testRun({
      id: 'U1', cabinetTypeId: CABINET_TYPE_IDS.UPPER, z: 54, height: 36, depth: 12, heightMode: 'auto',
      autoCount: false,
      ends: { left: { type: 'end_panel', width: null }, right: { type: 'end_panel', width: null } },
      items: [auto('U1-cabinet')], x: 40, width: 60,
    })]));
    expect(adjacent.ends.left).toEqual({ type: 'filler', width: null });
  });

  it('stretches a run edge to a soffit anchor', () => {
    const settings = { ...DEFAULT_SETTINGS, runFlex: 0 }; // Anchor placement, independent of box rounding.
    const room = syncRoom(soffitWall([
      testRun({
        id: 'B1', cabinetTypeId: CABINET_TYPE_IDS.UPPER, z: 54, height: 36, depth: 12, heightMode: 'auto',
        autoCount: false,
        ends: { left: { type: 'end_panel', width: null }, right: { type: 'end_panel', width: null } },
        items: [auto('B1-cabinet')], x: 110, width: 30,
      }),
    ]), settings);
    const result = stretchRun(room, 'S', 'B1', 'left', 101, settings);
    expect(result.ok).toBe(true);
    const run = runById(result.room, 'B1');
    expect({ x: run.x, width: run.width }).toEqual({ x: 100, width: 40 });
    expect(run.anchors.left)
      .toEqual({ to: 'soffit', soffitId: 'SF', offset: 0 });
    expect(run.ends.left).toEqual({ type: 'end_panel', width: null });
  });
});

describe('SPEC-20 partial soffit cover and flush ends', () => {
  it('uses the lowest overlapping soffit for height and molding', () => {
    const room = syncRoom(testRoom({ id: 'room', name: 'Room', profile: { ...DEFAULT_SETTINGS.defaultProfile }, walls: [
      testWall({
        id: 'S', x1: 0, y1: 0, x2: 144, y2: 0, height: 108, thickness: 4.5,
        soffits: [
          SF(),
          SF({ id: 'SG', x: 100, width: 40, bottom: 90, molding: 'none' }),
        ],
        runs: [testRun({
          id: 'U5', cabinetTypeId: CABINET_TYPE_IDS.UPPER, z: 54, height: 36, depth: 12, heightMode: 'auto',
          autoCount: false,
          ends: { left: { type: 'end_panel', width: null }, right: { type: 'end_panel', width: null } },
          items: [auto('U5-cabinet')], x: 90, width: 30,
        })],
      }),
    ] }), DEFAULT_SETTINGS);
    const wall = wallById(room, 'S');
    const run = runById(room, 'U5');

    expect({ z: run.z, height: run.height }).toEqual({ z: 54, height: 24 });
    expect(runMolding(wall, run)).toBe('crown');
    expect(roomDiagnostics(room, DEFAULT_SETTINGS).U5.warnings
      .filter((warning) => warning.code === 'soffit-conflict'))
      .toEqual([]);
  });

  it('projects landed walls from the host face', () => {
    const room = alcove();
    const view = wallSideView(wallById(room, 'H'), 'front');

    expect(landingProjection(room, view, 'W1')).toBe(30);
    expect(landingProjection(room, view, 'W2')).toBe(30);
    expect(landingProjection(room, view, 'nope')).toBeNull();
  });

  it('finds flush soffit sides and their wing-wall seams', () => {
    const room = alcove();
    const flush = SF({
      x: 69,
      width: 120,
      depth: 30,
      anchors: {
        left: { to: 'wall', wallId: 'W1', offset: 0 },
        right: { to: 'wall', wallId: 'W2', offset: 0 },
      },
    });
    const H2 = { ...wallById(room, 'H'), soffits: [flush] };
    const view = wallSideView(H2, 'front');

    expect(soffitFlushSides(room, view, flush)).toEqual({ left: true, right: true });
    expect(soffitFlushSides(room, view, { ...flush, depth: 14 }))
      .toEqual({ left: false, right: false });
    expect(soffitFlushSides(room, view, {
      ...flush,
      anchors: {
        ...flush.anchors,
        left: { ...flush.anchors.left, offset: 1 },
      },
    })).toEqual({ left: false, right: true });
    expect(soffitFlushSides(room, view, {
      ...flush,
      anchors: {
        ...flush.anchors,
        left: { ...flush.anchors.left, offset: -4.5 },
      },
    })).toEqual({ left: true, right: true });
    expect(soffitSeams(room, view)).toEqual([
      { wallId: 'W1', x: 69, bottom: 84 },
      { wallId: 'W2', x: 189, bottom: 84 },
    ]);
  });
});

describe('SPEC-21 crown line under soffits', () => {
  const lowCrown = (crownTop) => syncRoom(testRoom({
    crownLines: [{ id: 'L2', height: crownTop }],
    walls: [testWall({
      id: 'S', crownLineId: 'L2', soffits: [SF({ molding: 'none' })],
      runs: [testRun({
        id: 'U1', cabinetTypeId: CABINET_TYPE_IDS.UPPER, x: 40, width: 60, heightMode: 'auto',
        autoCount: false, depth: 12, items: [auto('U1-cabinet')],
        ends: { left: { type: 'end_panel' }, right: { type: 'end_panel' } },
      })],
    })],
  }), DEFAULT_SETTINGS);

  it('applies a soffit only when it governs the run crown line (ML2)', () => {
    for (const [crownTop, geometry, molding] of [
      [80, { z: 54, height: 20 }, 'crown'],
      [84, { z: 54, height: 30 }, 'none'],
      [96, { z: 54, height: 30 }, 'none'],
    ]) {
      const room = lowCrown(crownTop);
      const wall = wallById(room, 'S');
      const run = runById(room, 'U1');
      const profile = resolveProfile(DEFAULT_SETTINGS, room, wall);

      expect({ z: run.z, height: run.height }).toEqual(geometry);
      expect(runMolding(wall, run, profile)).toBe(molding);
      expect(roomDiagnostics(room, DEFAULT_SETTINGS).U1.warnings
        .filter((warning) => warning.code === 'soffit-conflict'))
        .toEqual([]);
    }
  });

  it('resolves explicit box tops and governing soffits', () => {
    expect(boxTopOf({ crownTop: 96, crownStackHeight: 6 })).toBe(90);
    expect(boxTopOf({ crownTop: 96, crownStackHeight: 6, boxTop: 70 })).toBe(70);

    const room = lowCrown(96);
    const wall = wallById(room, 'S');
    const run = runById(room, 'U1');
    expect(governingSoffit(
      wall,
      run,
      { ...DEFAULT_SETTINGS.defaultProfile, crownTop: 84 },
    )?.id).toBe('SF');
    expect(governingSoffit(
      wall,
      run,
      { ...DEFAULT_SETTINGS.defaultProfile, boxTop: 70 },
    )).toBeNull();
    expect(governingSoffit(
      wall,
      { ...run, x: 0, width: 30 },
      DEFAULT_SETTINGS.defaultProfile,
    )).toBeNull();
  });
});
