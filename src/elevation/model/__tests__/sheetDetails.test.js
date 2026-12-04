import { expect, it } from 'vitest';
import { CABINET_TYPE_IDS, DEFAULT_SETTINGS } from '../constants.js';
import { DEFAULT_DOOR_STYLE } from '../doorStyles.js';
import { resolveWall, syncRoom } from '../room.js';
import { runSections } from '../runSections.js';
import { roomDetails, toeKickDetail } from '../sheetDetails.js';
import { room, wall, run, auto } from '../../../test/builders.js';

it.each([
  { behaviour: 'sends the default toe kick section', runs: [{}], subtitles: ['4" TOE KICK - 3" SETBACK'] },
  { behaviour: 'deduplicates matching base runs', runs: [{}, {}], subtitles: ['4" TOE KICK - 3" SETBACK'] },
  { behaviour: 'sends separate toe kick heights', runs: [{}, { overrides: { toeKickHeight: 5 } }],
    subtitles: ['4" TOE KICK - 3" SETBACK', '5" TOE KICK - 3" SETBACK'] },
  { behaviour: 'omits details for upper runs', runs: [{ cabinetTypeId: CABINET_TYPE_IDS.UPPER, z: 54 }],
    subtitles: [] },
  { behaviour: 'omits furniture base details', runs: [{ overrides: { baseKind: 'furniture_base' } }],
    subtitles: [] },
])('$behaviour (DT1)', ({ runs, subtitles }) => {
  const settings = { ...DEFAULT_SETTINGS };
  const design = syncRoom(room({ walls: [wall({ runs: runs.map((values, index) => run({
    id: `run-${index}`, x: index * 72, width: 60, autoCount: false,
    items: [auto(`cab-${index}`)], ...values,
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
      { fill: 'grey', loop: { closed: true, points: [[20.25, 0], [21, 0], [21, 4], [20.25, 4]] } },
      { fill: 'none', loop: { closed: true, points: [[0, 4], [24, 4], [24, 34.5], [0, 34.5]] } },
      { fill: 'none', loop: { closed: true, points: [[0, 4], [24, 4], [24, 4.75], [0, 4.75]] } },
      { fill: 'none', loop: { closed: true, points: expect.any(Array) } },
    ],
    lines: [{ start: [18, 0], end: [26.375, 0] }],
    labels: [
      { text: 'TOE KICK', at: [19.25, 2], align: 'right', target: [20.625, 2.5] },
      { text: 'CABINET BOTTOM', at: [21.5, 6.5], align: 'right', target: [22, 4.375] },
      { text: 'CABINET DOOR', at: [25.375, 7], align: 'left', target: [24.46875, 6.5] },
    ],
    dims: [
      { p1: [21, 4], p2: [24, 4], angle: 0, at: 3.25, text: '3"' },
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

it('distinguishes frame and face offsets in wall and side order (DT1)', () => {
  const settings = { ...DEFAULT_SETTINGS, insetFrame: { ...DEFAULT_SETTINGS.insetFrame, thickness: 0.875 } };
  const design = syncRoom(room({
    doorStyles: [{ ...DEFAULT_DOOR_STYLE, id: 'thick', thickness: 1 }],
    walls: [
      wall({ id: 'first', runs: [
        run({ id: 'frame', wallSide: 'back', width: 36, style: { cabinetStyleId: 14 }, items: [auto('a')] }),
        run({ id: 'euro', width: 36, items: [auto('b')] }),
      ] }),
      wall({ id: 'second', y: 120, runs: [
        run({ id: 'thick', width: 36, doorStyleId: 'thick', items: [auto('c')] }),
        run({ id: 'duplicate', x: 72, width: 36, items: [auto('d')] }),
      ] }),
    ],
  }), settings);
  const details = roomDetails(design, settings);
  expect(details).toEqual([
    ...['front', 'back'].map((side) => {
      const view = resolveWall(design, design.walls[0], side);
      return toeKickDetail(design, view, view.runs[0], settings);
    }),
    toeKickDetail(design, resolveWall(design, design.walls[1]), design.walls[1].runs[0], settings),
  ]);
  expect(details.map(({ labels }) => labels[2].text)).toEqual(['CABINET DOOR', 'FACE FRAME', 'CABINET DOOR']);
  expect(details.map(({ window }) => window.maxX)).toEqual([26.375, 26.375, 26.5625]);
});
