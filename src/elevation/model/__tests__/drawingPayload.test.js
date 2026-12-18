import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { drawingZipName, toDrawingPayload as payloadWithEndViews } from '../drawingPayload.js';
import { CABINET_TYPE_IDS, DEFAULT_SETTINGS } from '../constants.js';
import { bandParts } from '../bandParts.js';
import { elevationParts } from '../elevationParts.js';
import { wallParts } from '../wallParts.js';
import { combinedCornerShapes, cornerParts } from '../cornerParts.js';
import { combinedViewOf } from '../combinedElevations.js';
import { shiftPayloadRecord } from '../combinedPayload.js';
import { wall as buildWall, room as buildRoom, run, opening, auto } from '../../../test/builders.js';
import { dropRepeatedWallHeight, elevationDimensions } from '../elevationDimensions.js';
import { cutEnds } from '../cutEnds.js';
import { elevationMarks } from '../elevationMarks.js';
import { elevationDoorDetails } from '../elevationDoorDetails.js';
import { runPulls } from '../pullLayouts.js';
import { partNumbers, wallBadgeGroups, wallMoldingBadges } from '../partNumbers.js';
import { DEFAULT_DOOR_STYLE } from '../doorStyles.js';
import { gridLeaves } from '../grid.js';
import { planParts } from '../planParts.js';
import { planDimensions } from '../planDimensions.js';
import { planMarks } from '../planMarks.js';
import { resolveWall, syncRoom } from '../room.js';
import { normalizeElevationDocument } from '../../store/persistence.js';
import { newAccessory } from '../accessories.js';
import { glassMarks } from '../glassMarks.js';
import { openingGeometry } from '../openings.js';
import { runDoorDetails } from '../doorDetails.js';
import * as showThroughModule from '../showThrough.js';
import { roomWith } from './helpers/showThroughRoom.js';
import { notchedFrameRoom, notchedFrameSettings } from './fixtures/notchedFrame.js';
import { topSegmentRoom, topSegmentSettings } from './fixtures/topSegments.js';

/** Wall elevations only: these tests predate end view elevations, which endViews.test.js covers (EV3). */
const toDrawingPayload = (...args) => {
  const payload = payloadWithEndViews(...args);
  return { ...payload, elevations: payload.elevations.filter(({ endView }) => !endView) };
};

it.each([{ x: 12, y: 24, width: 144, depth: 96 }])(
  'maps single-face elevation spans into plan coordinates and omits combined spans (SL5.7)',
  ({ x, y, width, depth }) => {
    const corners = [[x, y], [x + width, y], [x + width, y + depth], [x, y + depth]];
    const ids = ['top', 'right', 'bottom', 'left'];
    const design = syncRoom(buildRoom({
      wallOrder: ids,
      walls: ids.map((id, i) => buildWall({
        id, x1: corners[i][0], y1: corners[i][1],
        x2: corners[(i + 1) % 4][0], y2: corners[(i + 1) % 4][1],
        elevationForced: true,
        connections: {
          start: { wallId: ids[(i + 3) % 4], endpoint: 'end' },
          end: { wallId: ids[(i + 1) % 4], endpoint: 'start' },
        },
      })),
    }), DEFAULT_SETTINGS);
    const { elevations, plan } = toDrawingPayload(design, DEFAULT_SETTINGS);
    expect(elevations.map(({ letter }) => letter)).toEqual(['A', 'B', 'C', 'D']);
    for (const elevation of elevations) {
      const i = ids.indexOf(elevation.wallId);
      const left = [corners[i][0], -corners[i][1]];
      const right = [corners[(i + 1) % 4][0], -corners[(i + 1) % 4][1]];
      const wallFace = plan.parts.find(({ id }) => id === `${elevation.wallId}:wall`).points.slice(0, 2);
      expect(wallFace).toEqual([left, right]);
      expect(elevation.planSpan).toEqual({ left, right });
    }
    const top = elevations.find(({ wallId }) => wallId === 'top');
    expect(top.planSpan.left[1]).toBe(top.planSpan.right[1]);
    expect(top.planSpan.right[0] - top.planSpan.left[0]).toBe(top.length);
    const bottom = elevations.find(({ wallId }) => wallId === 'bottom');
    expect(bottom.planSpan.left[1]).toBe(bottom.planSpan.right[1]);
    expect(bottom.planSpan.right[0]).toBeLessThan(bottom.planSpan.left[0]);
    const combined = toDrawingPayload({ ...design,
      combinedElevations: [{ id: 'group', on: true, faces: ['top', 'bottom:back'] }],
    }, DEFAULT_SETTINGS).elevations.find(({ faces }) => faces);
    expect(combined.faces).toHaveLength(2);
    expect(combined).not.toHaveProperty('planSpan');
  },
);

it.each([
  [{ materialId: 'mat-white-melamine' }, { materialId: 'mat-white-oak', finish: 'Ebony' }, 'WHITE OAK BOX - EBONY'],
  [{ materialId: 'mat-textured-melamine', finish: 'Egger Nebraska Oak' },
    { materialId: 'mat-textured-melamine', finish: 'Egger Cashmere' }, 'EGGER CASHMERE MELAMINE BOX'],
])(
  'places cabinet box notes and finishes on individual and combined elevations (MT4.2)', (roomPick, cabinetPick, text) => {
    const config = { ...DEFAULT_SETTINGS, plotScale: 24 };
    const design = syncRoom(buildRoom({
      boxMaterial: roomPick,
      walls: [
        buildWall({ id: 'A', x1: 0, x2: 60,
          runs: [run({ id: 'a', x: 10, width: 30, items: [{ ...auto('cab-a'), boxMaterial: cabinetPick }] })] }),
        buildWall({ id: 'B', x1: 60, x2: 120,
          runs: [run({ id: 'b', x: 10, width: 30, items: [{ ...auto('cab-b'), boxMaterial: cabinetPick }] })] }),
        buildWall({ id: 'C', x1: 120, x2: 180,
          runs: [run({ id: 'c', x: 10, width: 30, items: [{ ...auto('cab-c'), boxMaterial: roomPick }] })] }),
      ],
      wallOrder: ['A', 'B', 'C'],
    }), config);
    const payload = toDrawingPayload(design, config);
    for (const [index, partId] of ['cab-a', 'cab-b'].entries()) {
      const elevation = payload.elevations[index];
      const part = elevation.parts.find(({ id }) => id === partId);
      expect(elevation.notes).toEqual([{
        partId, text, x: part.x + part.width / 2,
        z: part.z + 4.5, maxWidth: part.width - 3,
      }]);
    }
    expect(payload.elevations[2]).not.toHaveProperty('notes');
    const combined = syncRoom({ ...design,
      combinedElevations: [{ id: 'group', on: true, faces: ['A', 'B'] }],
    }, config);
    const elevation = toDrawingPayload(combined, config).elevations.find(({ faces }) => faces);
    expect(elevation.notes).toHaveLength(2);
    for (const note of elevation.notes) {
      const part = elevation.parts.find(({ id }) => id === note.partId);
      expect(note).toEqual({
        partId: part.id, text, x: part.x + part.width / 2,
        z: part.z + 4.5, maxWidth: part.width - 3,
      });
    }
  },
);

describe('ST6 step b step dimension payload', () => {
  it('exports both internal dimensions from a box segment through the existing dimensions field', () => {
    const payload = toDrawingPayload(topSegmentRoom(), topSegmentSettings);
    expect(payload.elevations[0].dimensions.filter(({ row }) => row === 'steps')).toEqual([
      { row: 'steps', kind: 'step', orientation: 'vertical', start: 32.5, end: 34.5,
        base: 36, at: 36, text: '2', textX: 39.75, textZ: 33.5 },
      { row: 'steps', kind: 'step', orientation: 'vertical', start: 32.5, end: 34.5,
        base: 54, at: 54, text: '2', textX: 50.25, textZ: 33.5 },
    ]);
  });
});

describe('ST4 step c top segment payload', () => {
  it('exports the split main top and dropped segment without changing the golden fixture', () => {
    const payload = toDrawingPayload(topSegmentRoom(), topSegmentSettings);
    expect(payload.elevations[0].parts.filter(({ kind }) => kind === 'countertop'))
      .toEqual(expect.arrayContaining([
        expect.objectContaining({ id: 'r:countertop', x: -0.75, width: 30.75, z: 34.5, height: 1.5 }),
        expect.objectContaining({ id: 'r:countertop:2', x: 60, width: 30.75, z: 34.5, height: 1.5 }),
        expect.objectContaining({ id: 'r:top-s', x: 30, width: 30, z: 32.5, height: 3.5 }),
      ]));
    expect(payload.elevations[0].parts.filter(({ kind }) => kind === 'countertop')).toHaveLength(3);
  });
});

describe('ST2 step c notched frame payload', () => {
  it('anchor 1: exports the base anchor outline and keeps all three opening holes', () => {
    const payload = toDrawingPayload(notchedFrameRoom(), notchedFrameSettings);
    const frames = payload.elevations[0].parts.filter(({ kind }) => kind === 'frame');
    expect(frames).toHaveLength(1);
    expect(frames[0]).toMatchObject({ x: 0, z: 4, width: 90, height: 30.5 });
    expect(frames[0].outline).toEqual([
      [0, 4], [90, 4], [90, 34.5], [59, 34.5],
      [59, 32.5], [31, 32.5], [31, 34.5], [0, 34.5],
    ]);
    expect(frames[0].holes).toEqual([
      { x: 1.5, z: 5.5, width: 28, height: 27.5 },
      { x: 31, z: 5.5, width: 28, height: 25.5 },
      { x: 60.5, z: 5.5, width: 28, height: 27.5 },
    ]);
  });

  it('anchor 2: omits the outline key for an unstepped frame', () => {
    const payload = toDrawingPayload(notchedFrameRoom({}), notchedFrameSettings);
    const frame = payload.elevations[0].parts.find(({ kind }) => kind === 'frame');
    expect(frame).toBeDefined();
    expect(frame).not.toHaveProperty('outline');
    expect(frame.holes).toHaveLength(3);
  });
});

const document = normalizeElevationDocument(
  JSON.parse(readFileSync(new URL('./fixtures/golden.json', import.meta.url), 'utf8')),
);
// Historical payload and pull comparisons keep their original layout with flex disabled.
const settings = { ...document.settings, runFlex: 0 };
const room = (name) => syncRoom(document.rooms.find((candidate) => candidate.name === name), settings);

function endPanelRoom() {
  const copy = structuredClone(document.rooms[0]);
  // A 120" host puts the same right return at x 95.125, with its opening at 98.125.
  copy.walls[0].y1 -= 48;
  copy.walls[1].runs[1].ends.right = { type: 'end_panel', width: null };
  copy.elevationOptions = { [copy.walls[0].id]: { returns: 'end' } };
  return syncRoom(copy, settings);
}

describe('DM8 step b end-view panel payload', () => {
  it('anchor 1: appends the opening at 98.125 and strips doorDetail from every payload part', () => {
    const synced = endPanelRoom();
    const payload = toDrawingPayload(synced, settings);
    const elevation = payload.elevations[0];
    const panel = elevation.parts.find(({ id }) => id.endsWith(':end_panel'));
    expect(panel).toMatchObject({ kind: 'end_panel', x: 95.125, z: 4, height: 30.5 });
    const faceDetails = elevationDoorDetails(synced, synced.walls[0], 'front', settings,
      new Set(elevation.parts.map(({ id }) => id)));
    expect(elevation.doorDetails).toEqual([...faceDetails, {
      partId: panel.id,
      openings: [{ x: 98.125, z: panel.z + 3, width: 18.875, height: panel.height - 6 }],
    }]);
    expect(payload.elevations.flatMap(({ parts }) => parts).every((part) => !('doorDetail' in part))).toBe(true);
  });

  it('anchor 2: omits end-view details when details are off, including with style tags on', () => {
    const synced = { ...endPanelRoom(), doorDetails: false, doorStyleTags: true };
    const payload = toDrawingPayload(synced, settings);
    for (const elevation of payload.elevations) {
      for (const part of elevation.parts) {
        expect(part).not.toHaveProperty('doorDetail');
        if (part.id.endsWith(':end_panel')) {
          expect(elevation.doorDetails.some(({ partId }) => partId === part.id)).toBe(false);
        }
      }
    }
  });

  it('carries combined jog end-view details through the cornerShapes option, shifted and deduplicated', () => {
    const { profiles } = JSON.parse(readFileSync(new URL('./fixtures/sectionProfiles.json', import.meta.url), 'utf8'));
    const outside = { ...profiles.find(({ id }) => id === 'am1'), kind: 'door_outside' };
    const config = { ...settings, sectionProfiles: [outside], teamDoorStyle: {
      ...DEFAULT_DOOR_STYLE, profiles: { ...DEFAULT_DOOR_STYLE.profiles, outside: outside.id },
    } };
    const link = (wallId, endpoint) => ({ wallId, endpoint });
    const wall = (id, x1, y1, x2, y2, start, end, runs = []) => buildWall({
      id, name: id, x1, y1, x2, y2, height: 96, thickness: 4.5, flipped: false,
      runs, openings: [], recesses: [], soffits: [], connections: { start, end },
    });
    const synced = syncRoom({ ...document.rooms[0], wallOrder: ['C', 'K', 'B', 'J', 'A'],
      combinedElevations: [{ id: 'group', on: true, faces: ['A', 'B', 'C'] }],
      walls: [
        wall('A', 0, 0, 100, 0, null, link('J', 'start'), [run({ id: 'a', x: 10, width: 30 })]),
        wall('J', 100, 0, 100, 48, link('A', 'end'), link('B', 'start'), [run({
          id: 'j', x: 0, width: 30, anchors: { left: true },
          ends: { left: { type: 'none' }, right: { type: 'end_panel', width: null } },
        })]),
        wall('B', 100, 48, 180, 48, link('J', 'end'), link('K', 'start'), [run({ id: 'b', x: 10, width: 30 })]),
        wall('K', 180, 48, 180, 0, link('B', 'end'), link('C', 'start')),
        wall('C', 180, 0, 260, 0, link('K', 'end'), null, [run({ id: 'c', x: 10, width: 30 })]),
      ],
    }, config);
    const combined = combinedViewOf(synced, 'C');
    const shapes = combinedCornerShapes(synced, combined, config);
    const seen = new Set();
    const expected = combined.faces.flatMap(({ key, dx }) => shapes.get(key).flatMap(({ parts }) =>
      parts.flatMap(({ id, doorDetail }) => {
        if (!doorDetail || seen.has(id)) return [];
        seen.add(id);
        return [shiftPayloadRecord({ partId: id,
          ...Object.fromEntries(Object.entries(doorDetail).filter(([, list]) => list.length)),
        }, dx)];
      })));
    expect(expected.length).toBeGreaterThan(0);
    expect(expected.every(({ profileLines, miters }) => profileLines.length > 0 && miters.length > 0)).toBe(true);
    expect(combined.faces.find(({ key }) => key === 'B').dx).toBe(80);
    expect(expected.some(({ openings }) => openings.some(({ x }) => x > 80))).toBe(true);
    const elevation = toDrawingPayload(synced, config).elevations.find(({ faces }) => faces);
    expect(elevation.doorDetails.filter(({ partId }) => partId.endsWith(':end_panel'))).toEqual(expected);
    expect(elevation.parts.every((part) => !('doorDetail' in part))).toBe(true);
  });
});

// Captured before HP5 step d: the existing golden snapshot covers derived rooms, not payloads.
// DM1 updated G1/G2; DM3 updated elevation rows. DM4 gives all rooms explicit rectangle
// molding picks: same box heights/front projections, actual profile outlines and side extents.
// DM7 updates centred-text fitting and pop-out levels; G2 also had a stale hash before DM7.
// FX2 step a returns G5's countertop past its recess side: width 37 -> 37.75; other payload fields stay unchanged.
// FX4 b.1 returns G1 wall 1's open left end: the tall's toe kick, top mold and crown only.
// FX5 f updates G2's panel-only back run from 24" to 3/4", including its miter and depth dimensions.
// PT1 step b adds only countertop outlines to plan.parts; all other payload fields stay unchanged.
// G6's stored hash was already stale on step a; verified against that payload before refreshing it.
// FX9 a moves only G4's Euro T faces and their dependent front projections in by 1/16".
// PT2 c: plan countertop parts are exposed-edge chains now; every other payload byte is unchanged.
// CC9.1: G2’s frame follows its cabinet, swapping only its and the end panel’s badge numbers (4 / 5).
// End stile fix (5312f37): G2 panel gaps shrink and corner filler minimums retain standard stiles.
// GC4: opaque wall solids
// GC5: part number placement
// GC5.1: plan mark placement
// GC5.2: smaller plan elevation markers
// RS1: return section faces at their true extents (door/frame drop, top reveal, bumper gap)
// SL5.3: omit cut-end dimensions and duplicate overall wall heights.
// SL5.3.1: replace full-height cut-edge spans with stub trims.
// DT2.2: toe kick fronts and their corner extents follow the face setback.
// SL9: rows are 1/4" apart; the first plan row and through lines stay 3/8" out.
const preHP5PayloadHashes = {
  'G1 Euro kitchen': '691aeff4ecc7e59eb1c9153c65ecf2f7c27b423b0caca6c79202dcb714bb9154',
  'G2 Face frame kitchen': 'f9cf9e6f5981d64566175261861f754ce055c4bf7471f306007160c353c5adb9',
  'G3 Bath alcove': 'a7b9839c779a8c8868594f8d252ecb5bb9e6e3419957d7665c66cd09118db27b',
  'G4 T-filler run': 'd29ea8cad3ea4c6c7857edca24eefa20ba843e23b3d48f0bfb6a0c9a530d7de5',
  'G5 Recess room': '7bb1a45e7c984fa472862efc241f0293588a795954bfdecb16b5c34f7dc509f4',
  'G6 Stacked runs': 'ffaff5f07f574d10dc37e71fe957d1cd3be8dcf20fe6e29d31d8a4dbfcf8a083',
};

// GC5.2's depth text moves are covered by the payload goldens; restore their old positions
// for the historical hashes. These fixtures deliberately have runFlex disabled.
const preGC52DepthTextAt = {
  'G1 Euro kitchen': { 10: [-42.25, 39.21875], 11: [-2.5625, 88.875] },
  'G2 Face frame kitchen': { 8: [36, 21] },
  'G6 Stacked runs': { 4: [-70, 31.375], 5: [-79, 29.6875] },
};
function payloadBeforeTextMoves(payload, name) {
  const copy = structuredClone(payload);
  // EV3 end markers are covered by the output goldens; these hashes compare wall elevations only.
  const wallLetters = new Set(copy.elevations.map(({ letter }) => letter));
  copy.plan.marks = copy.plan.marks.filter(({ kind, text }) => kind !== 'elevation' || wallLetters.has(text));
  // SL5.7's new spans are checked separately; keep the historical payload hashes.
  for (const elevation of copy.elevations) delete elevation.planSpan;
  // DT7's new wood top callouts are checked separately from these historical hashes.
  for (const elevation of copy.elevations) {
    if (!elevation.callouts) continue;
    elevation.callouts = elevation.callouts.filter(({ text }) => text !== 'WOOD TOP');
    if (!elevation.callouts.length) delete elevation.callouts;
  }
  if (name === 'G1 Euro kitchen') {
    // Assert PD3's clearance move before restoring that position too.
    const clearances = copy.plan.dimensions.filter(({ row, text }) => row === 'clearance' && text === '44 5/8');
    expect(clearances).toEqual([{
      row: 'clearance', kind: 'island', start: [-35.125, -1.875], end: [9.5, -1.875], offset: 0, text: '44 5/8',
    }]);
    clearances[0].start[1] = 2.125;
    clearances[0].end[1] = 2.125;
  }
  for (const [i, textAt] of Object.entries(preGC52DepthTextAt[name] ?? {})) {
    expect(copy.plan.dimensions[i].row).toBe('depth');
    copy.plan.dimensions[i].textAt = textAt;
  }
  return copy;
}

/** The round-40 fields only, so the first test keeps checking just those. */
const withoutParts = (payload) => ({
  ...payload,
  plan: undefined,
  elevations: payload.elevations.map((elevation) => {
    const copy = { ...elevation };
    delete copy.parts;
    delete copy.dimensions;
    delete copy.marks;
    delete copy.doorDetails;
    delete copy.partNumbers;
    delete copy.pulls;
    delete copy.interiors;
    delete copy.glassMarks;
    delete copy.planSpan;
    return copy;
  }),
});

describe('SPEC-40 drawing payload', () => {
  it('FX4 b.1: returns G1 wall 1 at its open left end and preserves the touching base stop', () => {
    const synced = room('G1 Euro kitchen');
    const parts = toDrawingPayload(synced, settings).elevations[0].parts;
    const tall = synced.walls[0].runs.find(({ cabinetTypeId }) => cabinetTypeId === CABINET_TYPE_IDS.TALL);
    const base = synced.walls[0].runs.find(({ cabinetTypeId }) => cabinetTypeId === CABINET_TYPE_IDS.BASE);
    // Anchor 4 calls this a free base end, but the golden fixture has a tall at x=0
    // touching the base at x=30. Only the tall's exposed left end is free (§1.0).
    expect(parts.filter(({ runId, kind }) => runId === tall.id
      && ['toe_kick', 'top_mold', 'crown'].includes(kind))
      .map(({ kind, x, width }) => [kind, x, width])).toEqual([
      ['toe_kick', 1, 28], ['top_mold', -0.25, 30.5], ['crown', -3, 36],
    ]);
    expect(parts.find(({ runId, kind }) => runId === base.id && kind === 'countertop').x).toBe(30);
  });

  it('HP5 step d anchor 1: disabling pulls preserves every pre-HP5 golden payload', () => {
    for (const { name } of document.rooms) {
      const synced = room(name);
      const payload = toDrawingPayload({ ...synced, showPulls: false }, settings);
      expect(payload.payloadVersion).toBe(1);
      for (const elevation of payload.elevations) {
        expect(elevation).not.toHaveProperty('pulls');
      }
      const legacy = structuredClone(payload);
      for (const elevation of legacy.elevations) delete elevation.glassMarks;
      expect(createHash('sha256').update(JSON.stringify(payloadBeforeTextMoves(legacy, name))).digest('hex'))
        .toBe(preHP5PayloadHashes[name]);
      const enabled = toDrawingPayload(synced, settings);
      for (const elevation of enabled.elevations) delete elevation.pulls;
      expect(enabled).toEqual(payload);
    }
  });

  it('HP5 step d anchor 2: carries every drawn golden face pull and all its centres', () => {
    for (const { name } of document.rooms) {
      const synced = room(name);
      const { elevations } = toDrawingPayload(synced, settings);
      expect(elevations.length).toBeGreaterThan(0);
      for (const elevation of elevations) {
        const wall = synced.walls.find(({ id }) => id === elevation.wallId);
        const view = resolveWall(synced, wall, elevation.side);
        const faceIds = new Set(elevation.parts.filter(({ kind }) => kind === 'face').map(({ id }) => id));
        const placements = view.runs.flatMap((run) => runPulls(synced, view, run, settings).pulls)
          .filter(({ partId }) => faceIds.has(partId));
        if (faceIds.size) expect(elevation.pulls.length).toBeGreaterThan(0);
        else expect(elevation).not.toHaveProperty('pulls');
        expect((elevation.pulls ?? []).map(({ partId }) => partId))
          .toEqual(placements.map(({ partId }) => partId));
        for (const { partId, outlines } of elevation.pulls ?? []) {
          expect(faceIds.has(partId)).toBe(true);
          expect(outlines).toHaveLength(placements.find((entry) => entry.partId === partId).centers.length);
        }
      }
      expect(elevations.map(({ letter, pulls }) => ({ letter, ...(pulls ? { pulls } : {}) })))
        .toMatchSnapshot(`${name} elevation pulls`);
      // Pulls remain visible with outlines only, independently of swing marks.
      for (const swingMarks of [true, false]) {
        expect(toDrawingPayload({ ...synced, doorDetails: false, swingMarks }, settings)
          .elevations.map(({ pulls }) => pulls)).toEqual(elevations.map(({ pulls }) => pulls));
      }
    }
  });

  it('HP5 step d anchor 3: omits pulls when both door and drawer picks are none', () => {
    const noPulls = { ...settings, doorPullId: 'none', drawerPullId: 'none' };
    for (const { name } of document.rooms) {
      const { elevations } = toDrawingPayload(room(name), noPulls);
      expect(elevations.length).toBeGreaterThan(0);
      for (const elevation of elevations) expect(elevation).not.toHaveProperty('pulls');
    }
  });

  it('HP2 step d anchor 1: omits swing marks from every golden room by default', () => {
    for (const { name } of document.rooms) {
      const synced = room(name);
      expect(synced).not.toHaveProperty('swingMarks');
      const payload = toDrawingPayload(synced, settings);
      expect(payload.payloadVersion).toBe(1);
      expect(payload.elevations.length).toBeGreaterThan(0);
      for (const elevation of payload.elevations) {
        expect(elevation).not.toHaveProperty('swingMarks');
      }
      expect(toDrawingPayload({ ...synced, swingMarks: false }, settings)).toEqual(payload);
    }
  });

  it('HP2 step d anchor 2: carries two swing lines per drawn door on front and back elevations', () => {
    for (const doorDetails of [true, false]) {
      const synced = { ...room('G1 Euro kitchen'), swingMarks: true, doorDetails };
      const payload = toDrawingPayload(synced, settings);
      expect(payload.payloadVersion).toBe(1);
      expect(payload.elevations.map(({ side }) => side)).toEqual(['front', 'front', 'front', 'back']);
      for (const elevation of payload.elevations) {
        expect(elevation.swingMarks.length).toBeGreaterThan(0);
        const faceIds = new Set(elevation.parts.filter(({ kind }) => kind === 'face').map(({ id }) => id));
        for (const { partId, lines } of elevation.swingMarks) {
          expect(faceIds.has(partId)).toBe(true);
          expect(lines).toHaveLength(2);
          for (const line of lines) {
            expect(Object.keys(line).sort()).toEqual(['x1', 'x2', 'z1', 'z2']);
            expect(Object.values(line).every(Number.isFinite)).toBe(true);
          }
        }
      }
    }
  });

  it('HP2 step d anchor 3: omits swing marks when every front is a drawer front', () => {
    const copy = structuredClone(room('G1 Euro kitchen'));
    copy.swingMarks = true;
    for (const run of copy.walls.flatMap(({ runs }) => runs)) {
      for (const node of gridLeaves(run.grid)) {
        if (node.kind === 'cabinet') node.face = { type: 'drawer_front' };
      }
    }
    const { elevations } = toDrawingPayload(syncRoom(copy, settings), settings);
    expect(elevations.length).toBeGreaterThan(0);
    for (const elevation of elevations) {
      expect(elevation.parts.some(({ kind }) => kind === 'face')).toBe(true);
      expect(elevation).not.toHaveProperty('swingMarks');
    }
  });

  it('DB8b omits the revision key unless a non-empty string is supplied', () => {
    const synced = room('G1 Euro kitchen');
    const identity = { id: synced.id, name: synced.name };
    expect(toDrawingPayload(synced, settings).room).toEqual(identity);
    for (const revision of [null, undefined, '', 2]) {
      expect(toDrawingPayload(synced, settings, { revision }).room).toEqual(identity);
    }
  });

  it('DB8b carries revision text within the geometry limit of 80 characters', () => {
    const synced = room('G1 Euro kitchen');
    expect(toDrawingPayload(synced, settings, { revision: 'DRAFT' }).room)
      .toEqual({ id: synced.id, name: synced.name, revision: 'DRAFT' });
    const revision = 'R'.repeat(80);
    expect(toDrawingPayload(synced, settings, { revision }).room.revision).toBe(revision);
    expect(toDrawingPayload(synced, settings, { revision: `${revision}X` }).room.revision).toBe(revision);
  });

  it('SPEC-50.15 anchor 1: includes default Arch D paper immediately after plotScale', () => {
    const synced = room('G1 Euro kitchen');
    const payload = toDrawingPayload(synced, DEFAULT_SETTINGS);
    expect(payload.paperSize).toBe('archD');
    const keys = Object.keys(payload);
    expect(keys[keys.indexOf('plotScale') + 1]).toBe('paperSize');
    const { paperSize, ...legacySettings } = settings;
    void paperSize;
    expect(toDrawingPayload(synced, legacySettings).paperSize).toBe('archD');
    expect(toDrawingPayload(synced, { ...settings, paperSize: 'a4' }).paperSize).toBe('archD');
  });

  it('SPEC-50.14 omits inch marks from G1 dimensions and keeps them on plan labels', () => {
    const { elevations, plan } = toDrawingPayload(room('G1 Euro kitchen'), settings);
    expect(elevations.find(({ letter }) => letter === 'A').dimensions.length).toBeGreaterThan(0);
    expect(plan.dimensions.filter(({ row }) => row === 'depth')).toHaveLength(7);
    for (const { text } of [...elevations.flatMap(({ dimensions }) => dimensions), ...plan.dimensions]) {
      expect(text).not.toContain('"');
    }
    expect(plan.marks.filter(({ kind }) => kind === 'label').map(({ text }) => text))
      .toEqual(['W1 · 48"']);
  });

  it('SPEC-50.13 anchor 9: exports every canvas badge once, aligned with front and back parts (G1)', () => {
    const synced = room('G1 Euro kitchen');
    const using = { ...settings, showPartNumbers: false };
    const { byKey } = partNumbers(synced, using);
    const { elevations } = toDrawingPayload(synced, using);
    expect(elevations[0].letter).toBe('A');
    expect(elevations.some(({ side }) => side === 'back')).toBe(true);
    for (const elevation of elevations) {
      const wall = synced.walls.find(({ id }) => id === elevation.wallId);
      const view = resolveWall(synced, wall, elevation.side);
      const pieces = wallBadgeGroups(synced, view, using).flatMap(({ pieces }) => pieces)
        .filter(({ id }) => byKey.has(id));
      const moldings = wallMoldingBadges(synced, view, using, byKey);
      const expected = [
        ...pieces.map(({ id }) => [id, String(byKey.get(id))]),
        ...moldings.map(({ key, label, number }) => [key, `${label} ${number}`]),
      ];
      expect(expected.length).toBeGreaterThan(0);
      expect(elevation.partNumbers.map(({ key, text }) => [key, text])).toEqual(expected);
      expect(new Set(elevation.partNumbers.map(({ key }) => key)).size).toBe(expected.length);
      expect(Object.keys(elevation).filter((key) => !['pulls', 'interiors', 'glassMarks'].includes(key)).slice(-2))
        .toEqual(['doorDetails', 'partNumbers']);
      for (const { id } of pieces) {
        const badge = elevation.partNumbers.find(({ key }) => key === id);
        const part = elevation.parts.find((part) => part.id === id);
        expect(part, `part for badge ${id} on elevation ${elevation.letter}`).toBeDefined();
        expect(badge.x).toBeGreaterThanOrEqual(part.x);
        expect(badge.x).toBeLessThanOrEqual(part.x + part.width);
      }
    }
  });

  it('has one elevation per lettered wall face, in letter order', () => {
    const island = '84063fed-ab0d-4a1d-ae05-ffe67decad5e';
    expect(withoutParts(toDrawingPayload(room('G1 Euro kitchen'), settings))).toEqual({
      payloadVersion: 1,
      units: 'in',
      plotScale: 24,
      paperSize: 'archD',
      room: { id: '7ee9fabb-5daf-4fb2-96f9-b24b9e1e546f', name: 'G1 Euro kitchen' },
      elevations: [
        {
          key: 'cb33d774-f31e-41c1-bbe4-198cbf981619', letter: 'A', wallId: 'cb33d774-f31e-41c1-bbe4-198cbf981619',
          side: 'front', title: 'Elevation A', wallLabel: 'Wall 1', length: 168, height: 96,
        },
        {
          key: '4afd9749-bbe8-4848-8a67-a1d063bdfce8', letter: 'B', wallId: '4afd9749-bbe8-4848-8a67-a1d063bdfce8',
          side: 'front', title: 'Elevation B', wallLabel: 'Wall 2', length: 120, height: 96,
        },
        {
          key: island, letter: 'C', wallId: island,
          side: 'front', title: 'Elevation C', wallLabel: 'Wall 4', length: 91.5, height: 36,
        },
        {
          key: `${island}:back`, letter: 'D', wallId: island,
          side: 'back', title: 'Elevation D', wallLabel: 'Wall 4', length: 91.5, height: 36,
        },
      ],
    });
    expect(toDrawingPayload(room('G3 Bath alcove'), settings).elevations.map(
      ({ letter, wallLabel, length, height }) => [letter, wallLabel, length, height],
    )).toEqual([['A', 'Wall 2', 168, 96]]);
  });

  it('names the zip after the room', () => {
    expect(drawingZipName('G1 Euro kitchen')).toBe('g1-euro-kitchen.zip');
    expect(drawingZipName('Bath #2 / Main')).toBe('bath-2-main.zip');
    expect(drawingZipName('  ')).toBe('room.zip');
  });

  it('SPEC-42.2 carries each wall face\'s parts, its bands, the wall\'s own parts, then its neighbours', () => {
    const synced = room('G1 Euro kitchen');
    const payload = toDrawingPayload(synced, settings);
    expect(payload.elevations.map((elevation) => elevation.parts.length)).toEqual([40, 34, 13, 13]);
    for (const elevation of payload.elevations) {
      const wall = synced.walls.find((candidate) => candidate.id === elevation.wallId);
      expect(elevation.parts).toEqual([
        ...elevationParts(synced, wall, elevation.side, settings),
        ...bandParts(synced, wall, elevation.side, settings),
        ...wallParts(synced, wall, elevation.side, settings),
        ...cornerParts(synced, wall, elevation.side, settings),
      ]);
    }
  });

  it('SPEC-43 carries each wall face\'s dimensions', () => {
    const synced = room('G1 Euro kitchen');
    const payload = toDrawingPayload(synced, settings);
    // DM3: elevation A merges its runs and drops the openings row; the island loses its open gaps.
    expect(payload.elevations.map((elevation) => elevation.dimensions.length)).toEqual([32, 29, 14, 14]);
    for (const elevation of payload.elevations) {
      const wall = synced.walls.find((candidate) => candidate.id === elevation.wallId);
      const cut = cutEnds(synced, resolveWall(synced, wall, elevation.side));
      const cutEdges = {
        left: cut.left ? Math.min(...elevation.parts.map(({ x }) => x)) : null,
        right: cut.right ? Math.max(...elevation.parts.map(({ x, width }) => x + width)) : null,
      };
      expect(elevation.dimensions).toEqual(dropRepeatedWallHeight(
        elevationDimensions(synced, wall, elevation.side, settings, { cutEdges }), { leftCut: cut.left },
      ));
    }
  });

  it('SPEC-43.3 carries each wall face\'s centreline marks', () => {
    const synced = room('G1 Euro kitchen');
    const payload = toDrawingPayload(synced, settings);
    expect(payload.elevations.map((elevation) => elevation.marks.length)).toEqual([1, 0, 0, 0]);
    for (const elevation of payload.elevations) {
      const wall = synced.walls.find((candidate) => candidate.id === elevation.wallId);
      expect(elevation.marks).toEqual(elevationMarks(synced, wall, elevation.side, settings));
    }
  });

  it('SPEC-44 carries the room in plan', () => {
    const synced = room('G1 Euro kitchen');
    const { plan } = toDrawingPayload(synced, settings);
    expect(Object.keys(plan)).toEqual(['parts', 'dimensions', 'marks']);
    expect(plan.parts).toHaveLength(78);
    expect(plan.parts).toEqual(planParts(synced, settings));
  });

  it('SPEC-45 carries the plan dimensions', () => {
    const synced = room('G1 Euro kitchen');
    const { plan } = toDrawingPayload(synced, settings);
    expect(plan.dimensions).toHaveLength(18);
    expect(plan.dimensions).toEqual(
      planMarks(synced, settings, planDimensions(synced, settings), plan.parts).dimensions,
    );
  });

  it('SPEC-45.1 carries the plan markers and labels', () => {
    const synced = room('G1 Euro kitchen');
    const { plan } = toDrawingPayload(synced, settings);
    expect(plan.marks).toHaveLength(8);
    expect(plan.marks).toEqual(planMarks(synced, settings, planDimensions(synced, settings), plan.parts).marks);
  });

  it('SPEC-46.4 carries each wall face\'s door details', () => {
    const synced = room('G1 Euro kitchen');
    const payload = toDrawingPayload(synced, settings);
    expect(payload.elevations.map((elevation) => elevation.doorDetails.length)).toEqual([11, 12, 6, 6]);
    for (const elevation of payload.elevations) {
      const wall = synced.walls.find((candidate) => candidate.id === elevation.wallId);
      const ids = new Set(elevation.parts.map(({ id }) => id));
      expect(elevation.doorDetails).toEqual(elevationDoorDetails(synced, wall, elevation.side, settings, ids));
    }
  });

  it('SPEC-46.4 draws each face in plan at its own thickness; the filler front follows the thickest with its shop thickness (G1)', () => {
    const BASE = 'b822e8ac-1a44-47ca-acec-ecb93caf7b8a';
    const CAB_24 = 'cfc9c904-3a11-43ee-a48d-88bef061b5ae';
    const CAB_36 = '0f652c26-5f80-4387-8a1b-1f35ada26b59';
    const copy = structuredClone(document.rooms.find((candidate) => candidate.name === 'G1 Euro kitchen'));
    copy.doorStyles = [{ ...DEFAULT_DOOR_STYLE, id: 'ds-thick', label: 'A', thickness: 1 }];
    const base = copy.walls.flatMap((wall) => wall.runs).find((run) => run.id === BASE);
    gridLeaves(base.grid).find((node) => node.id === CAB_24).doorStyleId = 'ds-thick';
    const { parts } = toDrawingPayload(syncRoom(copy, settings), settings).plan;
    const points = (id) => parts.find((part) => part.id === id).points;
    expect(points(`${CAB_24}:r`))
      .toEqual([[-35.9375, -53.9375], [-35.9375, -30.0625], [-34.9375, -30.0625], [-34.9375, -53.9375]]);
    expect(points(`${CAB_36}:rleft`))
      .toEqual([[-35.9375, -29.9375], [-35.9375, -12.0625], [-35.125, -12.0625], [-35.125, -29.9375]]);
    expect(points(`${BASE}:right`))
      .toEqual([[-35.75, 57], [-35.75, 59.125], [-34.9375, 59.125], [-34.9375, 57]]);
  });
});

const in14Room = (type = 'open', extra = {}) => roomWith([
  { id: 'a', face: { type, size: null, ...extra } },
]);
const in14Elevation = (room, effective = DEFAULT_SETTINGS) => toDrawingPayload(room, effective).elevations[0];
const shelfLines = [
  { x1: 24.8125, z1: 18.875, x2: 47.1875, z2: 18.875 },
  { x1: 47.1875, z1: 18.875, x2: 47.1875, z2: 19.625 },
  { x1: 47.1875, z1: 19.625, x2: 24.8125, z2: 19.625 },
  { x1: 24.8125, z1: 19.625, x2: 24.8125, z2: 18.875 },
];

afterEach(() => vi.restoreAllMocks());

describe('IN14 step e payload', () => {
  it('GM2: preserves window and door lineweights while shifting combined elevations', () => {
    const secondRun = run({ id: 'glass-run', x: 24, width: 24, autoCount: false,
      ends: { left: { type: 'none' }, right: { type: 'none' } },
      items: [{ id: 'glass-door', kind: 'cabinet', width: 24,
        face: { type: 'door', panelMaterial: 'glass', size: null } }],
    });
    const source = buildRoom({ walls: [
      buildWall({ id: 'A', x1: 0, y1: 0, x2: 144, y2: 0,
        connections: { start: null, end: { wallId: 'B', endpoint: 'start' } },
        runs: [run({ id: 'opaque-run', x: 0, width: 24 })],
        openings: [opening({ id: 'window-A', kind: 'window', width: 48, height: 14, sillZ: 50 })] }),
      buildWall({ id: 'B', x1: 144, y1: 0, x2: 288, y2: 0,
        connections: { start: { wallId: 'A', endpoint: 'end' }, end: null }, runs: [secondRun],
        openings: [opening({ id: 'window-B', kind: 'window', offset: 72, width: 36, height: 48, sillZ: 30 })] }),
    ], wallOrder: ['A', 'B'] });
    const separate = toDrawingPayload(source, DEFAULT_SETTINGS).elevations;
    const combined = toDrawingPayload({ ...source,
      combinedElevations: [{ id: 'group', on: true, faces: ['A', 'B'] }],
    }, DEFAULT_SETTINGS).elevations.find(({ faces }) => faces);
    expect(combined.faces.map(({ dx }) => dx)).toEqual([0, 144]);
    const expected = separate.flatMap(({ wallId, glassMarks: records = [] }) => records.map((record) => ({
      ...record, lines: record.lines.map((line) => ({ ...line,
        x1: line.x1 + (wallId === 'B' ? 144 : 0), x2: line.x2 + (wallId === 'B' ? 144 : 0),
      })),
    })));
    expect(expected).toHaveLength(3);
    expect(combined.glassMarks).toEqual(expected);
    for (const { lines } of combined.glassMarks) {
      expect(lines.map(({ weight }) => weight)).toEqual([70, 100, 35]);
    }
  });

  it('anchor 1: adds only window glass marks to the golden rooms and preserves legacy hashes', () => {
    const records = [];
    for (const { name } of document.rooms) {
      const synced = room(name);
      const payload = toDrawingPayload({ ...synced, showPulls: false }, settings);
      expect(payload.payloadVersion).toBe(1);
      for (const elevation of payload.elevations) {
        expect(elevation).not.toHaveProperty('interiors');
        expect(elevation).not.toHaveProperty('shapes');
        const wall = synced.walls.find(({ id }) => id === elevation.wallId);
        const view = resolveWall(synced, wall, elevation.side);
        const expected = view.openings.filter(({ kind }) => kind === 'window').map((opening) => ({
          partId: opening.id, lines: glassMarks(openingGeometry(opening, view.length, settings).jamb),
        }));
        expect(elevation.glassMarks ?? []).toEqual(expected);
        records.push(...expected);
        delete elevation.glassMarks;
      }
      expect(createHash('sha256').update(JSON.stringify(payloadBeforeTextMoves(payload, name))).digest('hex'))
        .toBe(preHP5PayloadHashes[name]);
    }
    expect(records).toHaveLength(1);
    expect(records[0].lines).toHaveLength(3);
    expect(records[0].lines.map(({ weight }) => weight)).toEqual([70, 100, 35]);
  });

  it('anchor 2: exports four box edges and four whole shelf sides for the open cabinet', () => {
    const room = in14Room();
    const before = structuredClone(room);
    const elevation = in14Elevation(room);
    expect(elevation.interiors).toEqual([{ partId: 'a', lines: [
      { x1: 24.75, z1: 4, x2: 24.75, z2: 34.5 },
      { x1: 47.25, z1: 4, x2: 47.25, z2: 34.5 },
      { x1: 24.75, z1: 4.75, x2: 47.25, z2: 4.75 },
      { x1: 24.75, z1: 33.75, x2: 47.25, z2: 33.75 },
      ...shelfLines,
    ], labels: [] }]);
    expect(elevation).not.toHaveProperty('glassMarks');
    expect(room).toEqual(before);
  });

  it('anchor 3: turns framed glass openings into holes and keeps just the shelf and three marks', () => {
    for (const doorDetails of [true, false]) {
      const room = { ...in14Room('door', { panelMaterial: 'glass' }), doorDetails, doorStyleTags: true };
      const elevation = in14Elevation(room);
      const details = runDoorDetails(room, room.walls[0], room.walls[0].runs[0], DEFAULT_SETTINGS)
        .parts.find(({ key }) => key === 'a:r');
      expect(elevation.parts.find(({ id }) => id === 'a:r').holes).toEqual(details.openings);
      expect(elevation.doorDetails.find(({ partId }) => partId === 'a:r')).not.toHaveProperty('openings');
      expect(elevation.doorDetails.find(({ partId }) => partId === 'a:r').tag).toEqual(details.label);
      expect(elevation.interiors).toEqual([{ partId: 'a', lines: shelfLines, labels: [] }]);
      expect(elevation.glassMarks).toEqual([{ partId: 'a:r', lines: details.openings.flatMap(glassMarks) }]);
      expect(elevation.glassMarks[0].lines).toHaveLength(3);
      expect(elevation.glassMarks[0].lines.map(({ weight }) => weight)).toEqual([70, 100, 35]);
      if (doorDetails) {
        const record = elevation.doorDetails.find(({ partId }) => partId === 'a:r');
        expect(record.profileLines ?? []).toEqual(details.lines);
        expect(record.miters ?? []).toEqual(details.miters);
      }
    }
  });

  it('anchor 4: labels the placed rod rectangle and omits unplaced and line-only accessory labels', () => {
    const rod = { ...newAccessory([], 'FR'), name: 'Fixed rod',
      size: { width: 'section', height: 1.25, depth: 1.25 }, lengthDeduction: 0.25,
      effects: [{ kind: 'line_bore_row' }] };
    const hook = { ...newAccessory([], 'HK'), name: 'Robe hook', size: { width: 3, height: 2, depth: 3 } };
    const line = { ...newAccessory([], 'LN'), name: 'Line only' };
    const room = in14Room();
    gridLeaves(room.walls[0].runs[0].grid)[0].interior = { accessories: [
      { accessoryId: 'FR', fromBottom: 20 }, { accessoryId: 'HK' },
      { accessoryId: 'LN', fromBottom: 10, qty: 2 },
    ] };
    const elevation = in14Elevation(room, { ...DEFAULT_SETTINGS, accessories: [rod, hook, line] });
    expect(elevation.interiors[0].labels).toEqual([
      { text: 'Fixed rod', x: 24.75, z: 24.125, width: 22.5, height: 1.25 },
    ]);
    expect(elevation.interiors[0].lines).toContainEqual({ x1: 24.75, z1: 14.75, x2: 47.25, z2: 14.75 });
  });

  it('anchor 6: omits the optional collections and face holes for closed opaque doors', () => {
    const elevation = in14Elevation(in14Room('door'));
    expect(elevation).not.toHaveProperty('interiors');
    expect(elevation).not.toHaveProperty('glassMarks');
    const faces = elevation.parts.filter(({ kind }) => kind === 'face');
    expect(faces).toHaveLength(1);
    expect(faces[0]).not.toHaveProperty('holes');
    expect(elevation.doorDetails.find(({ partId }) => partId === faces[0].id).openings).toHaveLength(1);
  });

  it('exports holes and marks for each pair half, but none for slab or short-face glass', () => {
    const room = { ...in14Room('pair_door', { panelMaterial: 'glass' }), doorStyleTags: true };
    const elevation = in14Elevation(room);
    expect(elevation.glassMarks.map(({ partId }) => partId)).toEqual(['a:rleft', 'a:rright']);
    for (const { partId, lines } of elevation.glassMarks) {
      const part = elevation.parts.find(({ id }) => id === partId);
      expect(part.holes).toHaveLength(1);
      expect(lines).toEqual(part.holes.flatMap(glassMarks));
      expect(elevation.doorDetails.find((detail) => detail.partId === partId)).not.toHaveProperty('openings');
    }
    for (const teamDoorStyle of [
      { ...DEFAULT_DOOR_STYLE, designId: 'slab' },
      { ...DEFAULT_DOOR_STYLE, shortFace: { ...DEFAULT_DOOR_STYLE.shortFace, slabBelow: 40 } },
    ]) {
      const slab = in14Elevation(room, { ...DEFAULT_SETTINGS, teamDoorStyle });
      expect(slab).not.toHaveProperty('interiors');
      expect(slab).not.toHaveProperty('glassMarks');
      for (const part of slab.parts) expect(part).not.toHaveProperty('holes');
    }
  });

  it('deduplicates segments, filters missing part ids and drops records with no lines', () => {
    const rect = { kind: 'shelf', x: 1, z: 2, width: 3, height: 4 };
    const entry = { itemId: 'a', glass: [{ partId: 'missing', openings: [rect], marks: shelfLines }],
      items: [rect, { ...rect }, { kind: 'edge', x: 1, z: 2, width: 0, height: 4 }] };
    const show = vi.spyOn(showThroughModule, 'wallShowThrough').mockReturnValue(new Map([
      ['a', entry], ['missing', { ...entry, itemId: 'missing' }],
    ]));
    const elevation = in14Elevation(in14Room());
    expect(elevation.interiors).toHaveLength(1);
    expect(elevation.interiors[0].lines).toHaveLength(4);
    expect(elevation.interiors[0].labels).toEqual([]);
    expect(elevation).not.toHaveProperty('glassMarks');
    show.mockReturnValue(new Map([['a', { ...entry, glass: [], items: [] }]]));
    expect(in14Elevation(in14Room())).not.toHaveProperty('interiors');
    const glass = { partId: 'a:r', openings: [rect], marks: [] };
    show.mockReturnValue(new Map([['a', { ...entry, glass: [glass], items: [] }]]));
    const emptyMarks = in14Elevation(in14Room('door'));
    expect(emptyMarks).not.toHaveProperty('glassMarks');
    expect(emptyMarks.parts.find(({ id }) => id === 'a:r').holes).toEqual([rect]);
  });
});
