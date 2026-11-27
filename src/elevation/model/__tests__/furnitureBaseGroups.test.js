import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CABINET_TYPE_IDS, DEFAULT_SETTINGS } from '../constants.js';
import { furnitureBaseGroups } from '../furnitureBaseGroups.js';
import { withBuildCache } from '../buildCache.js';
import { goldenRooms } from './helpers/goldenRooms.js';
import { room, run, wall, auto } from '../../../test/builders.js';
import { connectWallStops } from './helpers/wallStops.js';
import { syncRoom } from '../room.js';
import { normalizeElevationDocument } from '../../store/persistence.js';

const load = (name) => JSON.parse(readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), 'utf8'));
const document = normalizeElevationDocument(load('golden'));
const settings = { ...document.settings, sectionProfiles: load('sectionProfiles').profiles };
const template = document.rooms[0].walls[0].runs.find(({ cabinetTypeId }) => cabinetTypeId === CABINET_TYPE_IDS.BASE);
const runDefaults = { ...template, x: 30, width: 36, depth: 24, anchors: {}, overrides: {},
  ends: { left: { type: 'none', width: null }, right: { type: 'none', width: null } } };
const wallDefaults = { ...document.rooms[0].walls[0],
  x1: 0, y1: 0, x2: 120, y2: 0, flipped: false, connections: { start: null, end: null },
  endPanels: { start: null, end: null }, openings: [], joints: [] };
const roomDefaults = { ...document.rooms[0], wallOrder: [],
  profile: { ...document.rooms[0].profile, baseKind: 'furniture_base', furnitureBaseProfileId: 'fb4' } };
const groups = (stored, using = settings) => furnitureBaseGroups(syncRoom(stored, using), using);

it.each(['two walls', 'N2 projection', 'run end panel'])('sizes a furniture base at %s (RP3)', (contact) => {
  if (contact === 'N2 projection') {
    const loaded = goldenRooms().find(({ key }) => key === 'N2').load();
    const result = furnitureBaseGroups(syncRoom(loaded.room, loaded.settings), loaded.settings);
    expect(result.find(({ key }) => key === 'furniture_base:f6247069-6523-4261-8f96-29212be780e6'))
      .toMatchObject({ width: 60, orderedWidth: 61, height: 4, orderedHeight: 4.5, depth: 25.625 });
    return;
  }
  if (contact === 'run end panel') {
    const a = wall({ ...structuredClone(wallDefaults), id: 'A', x1: 0, y1: 120, x2: 0, y2: 0,
      connections: { start: null, end: { wallId: 'B', endpoint: 'start' } },
      runs: [run({ ...structuredClone(runDefaults), id: 'tall', x: 84, width: 36,
        cabinetTypeId: CABINET_TYPE_IDS.TALL, height: 86, heightMode: 'manual',
        anchors: { right: true }, items: [auto('tall-box')], blind: { right: 42 },
        ends: { left: { type: 'none' }, right: { type: 'blind', width: 3 } },
      })] });
    const b = wall({ ...structuredClone(wallDefaults), id: 'B', thickness: 0,
      connections: { start: { wallId: 'A', endpoint: 'end' }, end: null },
      runs: [run({ ...structuredClone(runDefaults), id: 'base', x: 0, width: 40,
        anchors: { left: true }, items: [auto('base-box')] })] });
    const [group] = furnitureBaseGroups(room({ ...structuredClone(roomDefaults), walls: [a, b] }), settings);
    expect(group).toMatchObject({ width: 36.8125, orderedWidth: 37.3125, orderedHeight: 4.5, depth: 25.6875 });
    return;
  }
  const stored = room({ ...structuredClone(roomDefaults), walls: [wall({
    ...structuredClone(wallDefaults), id: 'A', x2: 96,
    runs: [run({ ...structuredClone(runDefaults), id: 'base', x: 0, width: 96,
      items: [auto('box')], anchors: { left: true, right: true },
    })],
  })] });
  connectWallStops(stored, stored.walls[0]);
  const [group] = groups(stored);
  expect(group).toMatchObject({ orderedWidth: 97, orderedHeight: 4.5, depth: 25.6875 });
});
const stepped = () => {
  const stored = room({ ...structuredClone(roomDefaults), walls: [wall({ ...structuredClone(wallDefaults), id: 'A', runs: [
    run({ ...structuredClone(runDefaults), id: 'B', items: [auto('B:box')], x: 30, depth: 21 }),
    run({ ...structuredClone(runDefaults), id: 'T', items: [auto('T:box')], x: 0, width: 30, cabinetTypeId: CABINET_TYPE_IDS.TALL, anchors: { left: true } }),
  ] })] });
  connectWallStops(stored, stored.walls[0], ['start']);
  return stored;
};

describe('SPEC-50.7 step 495 furniture base groups', () => {
  it('orders one free 24-inch run with returned ends', () => {
    expect(groups(room({ ...structuredClone(roomDefaults), walls: [wall({ ...structuredClone(wallDefaults), id: 'A', runs: [run({ ...structuredClone(runDefaults), id: 'base', items: [auto('base:box')] })] })] }))).toEqual([{
      key: 'furniture_base:base', runIds: ['base'], bandIds: ['base:furniture_base'], height: 4, orderedHeight: 4.5,
      width: 37.625, orderedWidth: 37.625, depth: 25.6875,
      steps: [{ wallId: 'A', side: 'front', x1: 29.1875, x2: 66.8125, depth: 25.6875 }],
      faces: [{ wallId: 'A', side: 'front', runIds: ['base'] }],
    }]);
  });

  it('joins a tall and shallower base, records the depth seam, and scribes the wall end', () => {
    expect(groups(stepped())).toEqual([{
      key: 'furniture_base:T', runIds: ['T', 'B'], bandIds: ['T:furniture_base', 'B:furniture_base'], height: 4, orderedHeight: 4.5,
      width: 66.8125, orderedWidth: 67.3125, depth: 25.6875,
      steps: [
        { wallId: 'A', side: 'front', x1: 0, x2: 30, depth: 25.6875 },
        { wallId: 'A', side: 'front', x1: 30, x2: 66.8125, depth: 22.6875 },
      ], faces: [{ wallId: 'A', side: 'front', runIds: ['T', 'B'] }],
    }]);
  });

  it('separates touching bases with different heights', () => {
    const stored = stepped();
    stored.walls[0].runs[0].overrides.toeKickHeight = 6;
    expect(groups(stored).map(({ runIds, height, orderedHeight }) => ({ runIds, height, orderedHeight })))
      .toEqual([{ runIds: ['T'], height: 4, orderedHeight: 4.5 },
        { runIds: ['B'], height: 6, orderedHeight: 6.5 }]);
  });

  it('keeps inside corners separate and orders the cope to the return at the floor', () => {
    // The exposed blind panel takes A's base square to the wall; B copes to A's return.
    const a = wall({ ...structuredClone(wallDefaults), id: 'A', runs: [run({ ...structuredClone(runDefaults), id: 'long', items: [auto('long:box')], x: 84, width: 36, anchors: { right: true },
      cabinetTypeId: CABINET_TYPE_IDS.TALL, height: 86, heightMode: 'manual',
      ends: { left: { type: 'none', width: null }, right: { type: 'blind', width: 3 } }, blind: { right: 42 } })], x1: 0, y1: 120, x2: 0, y2: 0, connections: { start: null, end: { wallId: 'B', endpoint: 'start' } } });
    const b = wall({ ...structuredClone(wallDefaults), id: 'B', runs: [run({ ...structuredClone(runDefaults), id: 'cope', items: [auto('cope:box')], x: 0, width: 40, anchors: { left: true } })], connections: { start: { wallId: 'A', endpoint: 'end' }, end: null } });
    const result = furnitureBaseGroups(room({ ...structuredClone(roomDefaults), walls: [a, b] }), settings);
    expect(result).toHaveLength(2);
    expect(result[0]).toMatchObject({ key: 'furniture_base:long', width: 36.8125, orderedWidth: 37.3125 });
    expect(result[1]).toMatchObject({ key: 'furniture_base:cope', width: 15.125, orderedWidth: 15.125,
      steps: [{ wallId: 'B', side: 'front', x1: 25.6875, x2: 40.8125, depth: 25.6875 }] });
  });

  it('wraps both island faces and end panels without depth scribe', () => {
    const t = 4.5;
    const endPanelWidth = 0.75;
    const result = groups(room({ ...structuredClone(roomDefaults), walls: [wall({ ...structuredClone(wallDefaults), id: 'island', runs: [
      run({ ...structuredClone(runDefaults), id: 'front', items: [auto('front:box')], x: 0, width: 96, anchors: { left: true, right: true } }),
      run({ ...structuredClone(runDefaults), id: 'back', items: [auto('back:box')], x: 0, width: 96, depth: 12, wallSide: 'back', anchors: { left: true, right: true } }),
    ], x2: 96, thickness: t, endPanels: { start: { width: endPanelWidth }, end: { width: endPanelWidth } } })] }));
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({ key: 'furniture_base:front', runIds: ['front', 'back'],
      depth: 25.6875 + t + 13.6875, width: 96 + 2 * (endPanelWidth + 0.8125),
      orderedWidth: 96 + 2 * (endPanelWidth + 0.8125),
      faces: [{ wallId: 'island', side: 'front', runIds: ['front'] },
        { wallId: 'island', side: 'back', runIds: ['back'] }] });
  });

  it('returns no groups for toe kicks or an empty room', () => {
    expect(groups(room({ ...structuredClone(roomDefaults), walls: [wall({ ...structuredClone(wallDefaults), id: 'A', runs: [run({ ...structuredClone(runDefaults), id: 'toe', items: [auto('toe:box')], overrides: { baseKind: 'toe_kick' } })] })] }))).toEqual([]);
    expect(furnitureBaseGroups({ walls: [] }, settings)).toEqual([]);
  });

  it('closes links through an overlapping back face, maps back x, and preserves walk order', () => {
    const stored = room({ ...structuredClone(roomDefaults), walls: [wall({ ...structuredClone(wallDefaults), id: 'A', runs: [
      run({ ...structuredClone(runDefaults), id: 'right', items: [auto('right:box')], x: 60, width: 20, depth: 21 }),
      run({ ...structuredClone(runDefaults), id: 'left', items: [auto('left:box')], x: 10, width: 20 }),
      // Back x 40–105 maps to front x 15–80, bridging the two front runs.
      run({ ...structuredClone(runDefaults), id: 'bridge', items: [auto('bridge:box')], x: 40, width: 65, depth: 12, wallSide: 'back' }),
      run({ ...structuredClone(runDefaults), id: 'separate', items: [auto('separate:box')], x: 10, width: 20, depth: 12, wallSide: 'back' }),
    ], x2: 120 }), wall({ ...structuredClone(wallDefaults), id: 'first', runs: [run({ ...structuredClone(runDefaults), id: 'first-run', items: [auto('first-run:box')] })] })], wallOrder: ['first', 'A'] });
    const result = groups(stored);
    expect(result.map(({ key, runIds }) => ({ key, runIds }))).toEqual([
      { key: 'furniture_base:first-run', runIds: ['first-run'] },
      { key: 'furniture_base:left', runIds: ['left', 'right', 'bridge'] },
      { key: 'furniture_base:separate', runIds: ['separate'] },
    ]);
    expect(result[1]).toMatchObject({ width: 71.625, depth: 25.6875 + 4.5 + 13.6875 });
    expect(result[1].steps.find(({ side }) => side === 'back'))
      .toMatchObject({ x1: 14.1875, x2: 80.8125, depth: 13.6875 });
  });

  it('merges equal-depth spans within tolerance and sizes bases between two walls with team scribe (RP3)', () => {
    expect(DEFAULT_SETTINGS.scribe).toBe(0.5);
    const stored = room({ ...structuredClone(roomDefaults), walls: [wall({ ...structuredClone(wallDefaults), id: 'A', runs: [run({ ...structuredClone(runDefaults), id: 'L', items: [auto('L:box')], x: 0, width: 30, anchors: { left: true } }),
      run({ ...structuredClone(runDefaults), id: 'R', items: [auto('R:box')], x: 30, width: 36, anchors: { right: true } })], x2: 66 })] });
    connectWallStops(stored, stored.walls[0]);
    const resolved = syncRoom(stored, settings);
    resolved.walls[0].runs[1].x = 30 + 0.0000005;
    const result = furnitureBaseGroups(resolved, { ...settings, scribe: 0 });
    expect(result).toHaveLength(1);
    expect(result[0].orderedWidth).toBe(result[0].width);
    expect(result[0].orderedHeight).toBe(result[0].height);
    expect(result[0].steps).toHaveLength(1);
    const custom = furnitureBaseGroups(resolved, { ...settings, scribe: 1 });
    expect(custom[0].orderedWidth).toBe(custom[0].width + 2);
    expect(custom[0].orderedHeight).toBe(5);
    resolved.walls[0].runs[1].x = 30.000002;
    expect(furnitureBaseGroups(resolved, settings)).toHaveLength(2);
  });

  it('scribes square recess contacts while including the resolved wall offset in depth (RP3)', () => {
    const recessed = run({ ...structuredClone(runDefaults), id: 'recessed', items: [auto('recessed:box')], x: 30, width: 36, _plane: { recessId: 'recess', offset: -6 },
      anchors: { left: { to: 'recess', recessId: 'recess' }, right: { to: 'recess', recessId: 'recess' } } });
    const [group] = furnitureBaseGroups(room({ ...structuredClone(roomDefaults), walls: [wall({ ...structuredClone(wallDefaults), id: 'A', runs: [recessed], recesses: [{ id: 'recess', kind: 'recess',
      offsetFrom: 'left', offset: 30, width: 36, depth: 6, bottom: 0, height: null }] })] }), settings);
    expect(group).toMatchObject({ width: 36, orderedWidth: 37, orderedHeight: 4.5, depth: 19.6875 });
    const noScribeSetting = { ...settings };
    delete noScribeSetting.scribe;
    expect(furnitureBaseGroups(room({ ...structuredClone(roomDefaults), walls: [wall({ ...structuredClone(wallDefaults), id: 'A', runs: [recessed], recesses: [{ id: 'recess', kind: 'recess',
      offsetFrom: 'left', offset: 30, width: 36, depth: 6, bottom: 0, height: null }] })] }), noScribeSetting)[0]).toEqual(group);
  });

  it('requires opposite-face overlap and matching height, independent of wall flip', () => {
    for (const flipped of [false, true]) {
      const stored = room({ ...structuredClone(roomDefaults), walls: [wall({ ...structuredClone(wallDefaults), id: 'A', runs: [run({ ...structuredClone(runDefaults), id: 'front', items: [auto('front:box')], x: 0, width: 30 }),
        // Back x 60–90 maps to front x 30–60: it only touches the front run.
        run({ ...structuredClone(runDefaults), id: 'back', items: [auto('back:box')], x: 60, width: 30, depth: 12, wallSide: 'back' }),
      ], flipped })] });
      expect(groups(stored)).toHaveLength(2);
      stored.walls[0].runs[1].x = 75;
      expect(groups(stored)).toHaveLength(1);
      stored.walls[0].runs[1].overrides.toeKickHeight = 6;
      expect(groups(stored)).toHaveLength(2);
    }
  });
});

it('orders one furniture base with two depth steps across joined runs (D6)', () => {
  const loaded = goldenRooms().find(({ key }) => key === 'S4').load();
  loaded.room.profile = { ...loaded.room.profile, baseKind: 'furniture_base' };
  for (const wall of loaded.room.walls) for (const run of wall.runs) {
    if (run.id === 'Base-R') run.depth = 21;
  }
  const subject = syncRoom(loaded.room, loaded.settings);
  const actual = withBuildCache(() => furnitureBaseGroups(subject, loaded.settings), subject);
  expect(actual).toEqual([{
    key: 'furniture_base:Base-L', runIds: ['Base-L', 'Base-R'],
    bandIds: ['Base-L:furniture_base', 'Base-R:furniture_base'],
    height: 4, orderedHeight: 4.5, width: 121.4375, orderedWidth: 121.4375, depth: 25.6875,
    steps: [
      { wallId: 'W1', side: 'front', x1: -0.8125, x2: 60, depth: 25.6875 },
      { wallId: 'W1', side: 'front', x1: 60, x2: 120.625, depth: 22.6875 },
    ],
    faces: [{ wallId: 'W1', side: 'front', runIds: ['Base-L', 'Base-R'] }],
  }]);
});
