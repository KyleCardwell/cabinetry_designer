import { expect, it } from 'vitest';
import { CABINET_TYPE_IDS, DEFAULT_SETTINGS } from '../constants.js';
import { DEFAULT_DOOR_STYLE } from '../doorStyles.js';
import { resolveWall, syncRoom } from '../room.js';
import { runSections } from '../runSections.js';
import { furnitureBaseDetail, roomDetails, toeKickDetail } from '../sheetDetails.js';
import { room, wall, run, auto } from '../../../test/builders.js';
import { profiles } from './fixtures/sectionProfiles.json';

it.each([
  { behaviour: 'draws the picked furniture base profile', profileId: 'fb4' },
  { behaviour: 'marks an unpicked furniture base TBD', profileId: null },
  { behaviour: 'gives a flush TBD furniture base room for its marker', profileId: null, proud: 0 },
  { behaviour: 'draws the deck, rail and inset door above a furniture base', profileId: 'fb4', framed: true },
])('$behaviour (DT2)', ({ profileId, proud = 0.8125, framed = false }) => {
  const settings = { ...DEFAULT_SETTINGS, sectionProfiles: profiles };
  const design = syncRoom(room({ walls: [wall({ runs: [run({
    width: 60, autoCount: false, ...(framed ? { style: { cabinetStyleId: 14 } } : {}),
    overrides: { baseKind: 'furniture_base', furnitureBaseProfileId: profileId, furnitureBaseProud: proud },
    items: [{ ...auto('front'), face: { type: 'door', size: null } }],
  })] })] }), settings);
  const details = roomDetails(design, settings);
  expect(details).toHaveLength(1);
  const detail = details[0];
  const view = resolveWall(design, design.walls[0]);
  const subject = view.runs[0];
  expect(toeKickDetail(design, view, subject, settings)).toBeNull();
  expect(furnitureBaseDetail(design, view, subject, settings)).toEqual(detail);
  const sections = runSections(design, view, subject, settings);
  const box = sections.find(({ piece }) => piece === 'box');
  const faces = sections.find(({ piece }) => piece === 'faces');
  const Bk = framed ? faces.front : 24.875;
  const Bf = framed ? Bk + 0.8125 : proud === 0 ? 25.625 : 25.6875;
  const mid = framed ? (Bk + Bf) / 2 : proud === 0 ? 25.25 : 25.28125;
  const z = framed ? box.z : 4;
  expect(detail).toEqual({
    kind: 'furniture_base', title: 'Furniture Base Detail',
    subtitle: profileId ? 'FURNITURE BASE 4' : 'TBD',
    window: { minX: 18, maxX: Bf + 1.5, minY: 0, maxY: framed ? z + 6 : 9 },
    parts: [
      { fill: profileId ? 'grey' : 'none', loop: { closed: true, points: profileId
        ? [[Bk, 4], [Bk + 0.5, 4], [Bf, 3.6875], [Bf, 0], [Bk, 0]]
        : [[Bk, 0], [Bf, 0], [Bf, 4], [Bk, 4]] } },
      { fill: 'none', loop: { closed: true, points: [
        [box.back, z], [24, z], [24, z + box.height], [box.back, z + box.height],
      ] } },
      { fill: 'none', loop: { closed: true, points: framed
        ? [[box.back, z + 0.75], [24, z + 0.75], [24, z + 1.5], [box.back, z + 1.5]]
        : [[0, 4], [24, 4], [24, 4.75], [0, 4.75]] } },
      ...(framed ? [{ fill: 'none', loop: { closed: true, points: [
        [faces.back, faces.z], [Bk, faces.z], [Bk, z + 1.5], [faces.back, z + 1.5],
      ] } }] : []),
      { fill: 'none', loop: { closed: true, points: [
        [faces.back, framed ? z + 1.5625 : faces.z], [Bk, framed ? z + 1.5625 : faces.z],
        [Bk, faces.z + faces.height], [faces.back, faces.z + faces.height],
      ] } },
    ],
    lines: [
      { start: [18, 0], end: [Bf + 1.5, 0] },
      { start: [Bk, 4], end: [24, 4] },
    ],
    labels: [
      { text: 'FURNITURE BASE', at: [23, framed ? 1 : 2], align: 'right',
        target: [mid, framed ? 1 : 3] },
      ...(framed ? [{ text: 'FACE FRAME', at: [23, 3], align: 'right',
        target: [(faces.back + Bk) / 2, z + 0.75] }] : []),
      { text: 'CABINET BOTTOM', at: [21.5, framed ? z + 3.5 : 6.5], align: 'right',
        target: [20.5, framed ? z + 1.125 : 4.375], leader: 'below' },
      { text: 'CABINET DOOR', at: [Bf + 0.5, framed ? z + 4 : 7], align: 'left',
        target: [(faces.back + Bk) / 2, framed ? z + 3.5 : 6.5] },
    ],
    dims: [
      { p1: [Bf, 0], p2: [Bf, 4], angle: 90, at: Bf + 0.75, text: '4"' },
      ...(framed ? [{ p1: [Bk, z], p2: [Bk, z + 1.5], angle: 90,
        at: Bf + 0.75, text: '1 1/2"' }] : []),
    ],
    ...(!profileId ? { unknownAt: [mid, 2] } : {}),
  });
  expect(detail.parts).toHaveLength(framed ? 5 : 4);
});

it('orders toe kicks before furniture bases and groups furniture bases by height (DT2)', () => {
  const settings = { ...DEFAULT_SETTINGS, sectionProfiles: profiles };
  for (const { overrides, kinds, subtitles } of [
    { overrides: [{ baseKind: 'furniture_base' }, {}],
      kinds: ['toe_kick', 'furniture_base'], subtitles: ['4" TOE KICK - 3" SETBACK', 'TBD'] },
    { overrides: [
      { baseKind: 'furniture_base', furnitureBaseProfileId: 'fb4' },
      { baseKind: 'furniture_base', furnitureBaseProfileId: 'fb4', toeKickHeight: 6 },
    ], kinds: ['furniture_base', 'furniture_base'], subtitles: ['FURNITURE BASE 4', 'FURNITURE BASE 4'] },
  ]) {
    const design = syncRoom(room({ walls: [wall({ runs: overrides.map((values, index) => run({
      id: `run-${index}`, x: index * 72, width: 60, autoCount: false, overrides: values,
      items: [{ ...auto(`cab-${index}`), face: { type: 'door', size: null } }],
    })) })] }), settings);
    const details = roomDetails(design, settings);
    expect(details.map(({ kind }) => kind)).toEqual(kinds);
    expect(details.map(({ subtitle }) => subtitle)).toEqual(subtitles);
    if (kinds[0] === 'furniture_base') {
      expect(details.map(({ dims }) => dims[0].text)).toEqual(['4"', '6"']);
    }
  }
});

it.each([
  { behaviour: 'sends the default toe kick section', runs: [{}], subtitles: ['4" TOE KICK - 3" SETBACK'] },
  { behaviour: 'draws default pair doors in the toe kick detail', round: 'DT2.2',
    runs: [{ items: [auto('pair')] }], subtitles: ['4" TOE KICK - 3" SETBACK'] },
  { behaviour: 'deduplicates matching base runs', runs: [{}, {}], subtitles: ['4" TOE KICK - 3" SETBACK'] },
  { behaviour: 'sends separate toe kick heights', runs: [{}, { overrides: { toeKickHeight: 5 } }],
    subtitles: ['4" TOE KICK - 3" SETBACK', '5" TOE KICK - 3" SETBACK'] },
  { behaviour: 'omits details for upper runs', runs: [{ cabinetTypeId: CABINET_TYPE_IDS.UPPER, z: 54 }],
    subtitles: [] },
].map((row) => ({ round: 'DT1', ...row })))('$behaviour ($round)', ({ runs, subtitles }) => {
  const settings = { ...DEFAULT_SETTINGS };
  const design = syncRoom(room({ walls: [wall({ runs: runs.map((values, index) => run({
    id: `run-${index}`, x: index * 72, width: 60, autoCount: false,
    items: [{ ...auto(`cab-${index}`), face: { type: 'door', size: null } }], ...values,
  })) })] }), settings);
  const details = roomDetails(design, settings);
  expect(details.map(({ subtitle }) => subtitle)).toEqual(subtitles);
  const view = resolveWall(design, design.walls[0]);
  expect(toeKickDetail(design, view, view.runs[0], settings)).toEqual(details[0] ?? null);
  if (!details.length) return;

  const detail = details[0];
  expect(detail).toMatchObject({
    kind: 'toe_kick', title: 'Toe Kick Detail',
    window: { minX: 18, maxX: 26.375, minY: 0, maxY: 9 },
    parts: [
      { fill: 'grey', loop: { closed: true, points: [[21.125, 0], [21.875, 0], [21.875, 4], [21.125, 4]] } },
      { fill: 'none', loop: { closed: true, points: [[0, 4], [24, 4], [24, 34.5], [0, 34.5]] } },
      { fill: 'none', loop: { closed: true, points: [[0, 4], [24, 4], [24, 4.75], [0, 4.75]] } },
      { fill: 'none', loop: { closed: true, points: expect.any(Array) } },
    ],
    lines: [{ start: [18, 0], end: [26.375, 0] }],
    labels: [
      { text: 'TOE KICK', at: [20.125, 2], align: 'right', target: [21.5, 2.5] },
      { text: 'CABINET BOTTOM', at: [21.5, 6.5], align: 'right', target: [20.5, 4.375], leader: 'below' },
      { text: 'CABINET DOOR', at: [25.375, 7], align: 'left', target: [24.46875, 6.5] },
    ],
    dims: [
      { p1: [21.875, 4], p2: [24.875, 4], angle: 0, at: 3.25, text: '3"' },
      { p1: [24, 0], p2: [24, 4], angle: 90, at: 25.625, text: '4"' },
    ],
  });
  const sections = runSections(design, view, view.runs[0], settings);
  const box = sections.find(({ piece }) => piece === 'box');
  const faces = sections.find(({ piece }) => piece === 'faces');
  expect(detail.window.maxX - detail.window.minX).toBe(6 + (faces.front - box.front) + 1.5);
  expect(detail.window.maxY - detail.window.minY).toBe(box.z + 5);
  expect(detail.parts[3].loop.points).toEqual([
    [faces.back, faces.z], [faces.front, faces.z],
    [faces.front, faces.z + faces.height], [faces.back, faces.z + faces.height],
  ]);
});

it('draws the deck up, bottom rail and inset door in a face frame toe kick detail (DT1.3)', () => {
  const settings = { ...DEFAULT_SETTINGS };
  const design = syncRoom(room({ walls: [wall({ runs: [run({
    width: 60, autoCount: false, style: { cabinetStyleId: 14 },
    items: [{ ...auto('front'), face: { type: 'door', size: null } }],
  })] })] }), settings);
  const details = roomDetails(design, settings);
  expect(details).toHaveLength(1);
  const view = resolveWall(design, design.walls[0]);
  const sections = runSections(design, view, view.runs[0], settings);
  const box = sections.find(({ piece }) => piece === 'box');
  const faces = sections.find(({ piece }) => piece === 'faces');
  const z = box.z;
  const F = faces.front;
  const t = F - 3;
  const mid = (faces.back + F) / 2;
  const detail = details[0];
  expect(toeKickDetail(design, view, view.runs[0], settings)).toEqual(detail);
  expect(detail).toMatchObject({
    kind: 'toe_kick', title: 'Toe Kick Detail', subtitle: '4" TOE KICK - 3" SETBACK',
    window: { minX: 18, maxX: F + 1.5, minY: 0, maxY: z + 6 },
    parts: [
      { fill: 'grey', loop: { closed: true, points: [[t - 0.75, 0], [t, 0], [t, 4], [t - 0.75, 4]] } },
      { fill: 'none', loop: { closed: true, points: [
        [box.back, z], [24, z], [24, z + box.height], [box.back, z + box.height],
      ] } },
      { fill: 'none', loop: { closed: true, points: [
        [box.back, z + 0.75], [24, z + 0.75], [24, z + 1.5], [box.back, z + 1.5],
      ] } },
      { fill: 'none', loop: { closed: true, points: [
        [faces.back, faces.z], [F, faces.z], [F, z + 1.5], [faces.back, z + 1.5],
      ] } },
      { fill: 'none', loop: { closed: true, points: [
        [faces.back, z + 1.5625], [F, z + 1.5625],
        [F, faces.z + faces.height], [faces.back, faces.z + faces.height],
      ] } },
    ],
    labels: [
      { text: 'TOE KICK', at: [t - 1.75, 2], align: 'right', target: [t - 0.375, 2.5] },
      { text: 'CABINET BOTTOM', at: [21.5, z + 3.5], align: 'right',
        target: [20.5, z + 1.125], leader: 'below' },
      { text: 'FACE FRAME', at: [F + 0.375, 1], align: 'right',
        target: [mid, z + 0.375], leader: 'above' },
      { text: 'CABINET DOOR', at: [F + 0.5, z + 4], align: 'left', target: [mid, z + 3.5] },
    ],
    dims: [
      { p1: [t, 4], p2: [F, 4], angle: 0, at: 3.25, text: '3"' },
      { p1: [24, 0], p2: [24, 4], angle: 90, at: F + 0.75, text: '4"' },
      { p1: [24, z], p2: [24, z + 1.5], angle: 90, at: F + 0.75, text: '1 1/2"' },
    ],
  });
});

it('distinguishes frames and ignores face offsets in wall and side order (DT1.1)', () => {
  const settings = { ...DEFAULT_SETTINGS, insetFrame: { ...DEFAULT_SETTINGS.insetFrame, thickness: 0.875 } };
  const design = syncRoom(room({
    doorStyles: [{ ...DEFAULT_DOOR_STYLE, id: 'thick', thickness: 1 }],
    walls: [
      wall({ id: 'first', runs: [
        run({ id: 'frame', wallSide: 'back', width: 36, style: { cabinetStyleId: 14 },
          items: [{ ...auto('a'), face: { type: 'door', size: null } }] }),
        run({ id: 'euro', width: 36, items: [{ ...auto('b'), face: { type: 'door', size: null } }] }),
      ] }),
      wall({ id: 'second', y: 120, runs: [
        run({ id: 'thick', width: 36, doorStyleId: 'thick',
          items: [{ ...auto('c'), face: { type: 'door', size: null } }] }),
        run({ id: 'duplicate', x: 72, width: 36,
          items: [{ ...auto('d'), face: { type: 'door', size: null } }] }),
      ] }),
    ],
  }), settings);
  const details = roomDetails(design, settings);
  expect(details).toEqual(['front', 'back'].map((side) => {
    const view = resolveWall(design, design.walls[0], side);
    return toeKickDetail(design, view, view.runs[0], settings);
  }));
  expect(details.map(({ labels }) => labels[2].text)).toEqual(['CABINET DOOR', 'FACE FRAME']);
  expect(details.map(({ window }) => window.maxX)).toEqual([26.375, 26.375]);
});

it('uses the first run with fronts for matching toe kicks in either walk order (DT1.1)', () => {
  const settings = { ...DEFAULT_SETTINGS };
  for (const type of ['door', 'drawer_front', 'false_front']) {
    for (const tFillerFirst of [false, true]) {
      const base = run({ id: 'base', width: 60, autoCount: false,
        items: [{ ...auto('front'), face: { type, size: null } }] });
      const tFiller = run({ id: 't-filler', x: 72, width: 60, autoCount: false, tFiller: 'all',
        items: [{ ...auto('open'), face: { type: 'open', size: null } }] });
      const design = syncRoom(room({ walls: [wall({
        runs: tFillerFirst ? [tFiller, base] : [base, tFiller],
      })] }), settings);
      const details = roomDetails(design, settings);
      expect(details).toHaveLength(1);
      const view = resolveWall(design, design.walls[0]);
      const subject = view.runs.find(({ id }) => id === 'base');
      expect(details[0]).toEqual(toeKickDetail(design, view, subject, settings));
      expect(details[0].subtitle).toBe('4" TOE KICK - 3" SETBACK');
      expect(details[0].parts[3].loop.points[0][0]).toBe(subject.depth + settings.bumperThickness);
      expect(details[0].labels[2].text).toBe('CABINET DOOR');
    }
  }
});

it('draws an open box without a face and labels the face for T-filler-only rooms (DT1.1)', () => {
  const settings = { ...DEFAULT_SETTINGS };
  for (const tFillers of [['none', 'none'], ['all', 'all'], ['all', 'none']]) {
    const design = syncRoom(room({ walls: [wall({ runs: tFillers.map((tFiller, index) => run({
      id: `run-${index}`, x: index * 72, width: 60, autoCount: false, tFiller,
      items: [{ ...auto(`open-${index}`), face: { type: 'open', size: null } }],
    })) })] }), settings);
    const details = roomDetails(design, settings);
    expect(details).toHaveLength(1);
    const detail = details[0];
    expect(detail.subtitle).toBe('4" TOE KICK - 3" SETBACK');
    if (tFillers.every((tFiller) => tFiller === 'all')) {
      expect(detail.parts).toHaveLength(4);
      expect(detail.labels.map(({ text }) => text)).toEqual(['TOE KICK', 'CABINET BOTTOM', 'T-FILLER']);
    } else {
      expect(detail.parts).toHaveLength(3);
      expect(detail.labels.map(({ text }) => text)).toEqual(['TOE KICK', 'CABINET BOTTOM']);
      expect(detail.window.maxX).toBe(25.5);
      expect(detail.dims[1].at).toBe(24.75);
      expect(detail.lines[0].end).toEqual([25.5, 0]);
    }
  }
});
