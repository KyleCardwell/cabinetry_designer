import { expect, it } from 'vitest';
import { auto, room, run, wall } from '../../../test/builders.js';
import { CABINET_TYPE_IDS, DEFAULT_SETTINGS } from '../constants.js';
import { endViewPartNumbers } from '../endViewPartNumbers.js';
import { endViewDrawing, endViewPayload, endViews } from '../endViews.js';
import { partNumbers } from '../partNumbers.js';
import { syncRoom } from '../room.js';
import { S, legShape, noEnds } from './fixtures/legs.js';
import { goldenRooms } from './helpers/goldenRooms.js';

it.each([
  { key: 'N2', label: 'Wall 3 right end', expected: [['36', 17.90625, 19.25], ['38', 4.25, 17.25], ['39', 29.0625, 17.25]] },
  { key: 'G1', label: 'Wall 1 start', expected: [['1', 20.4375, 47]] },
  { key: 'G1', label: 'Wall 4 start', expected: [['30', 22.625, 17.25]] },
])('numbers the visible panels and legs at $key $label (EV5.2)', ({ key, label, expected }) => {
  const { room: input, settings } = goldenRooms().find((entry) => entry.key === key).load();
  const synced = syncRoom(input, settings);
  const view = endViews(synced, settings).find((entry) => entry.label === label);
  const payload = endViewPayload(synced, view, 'A1', settings);
  expect(payload.partNumbers.map(({ text, x, z }) => [text, x, z])).toEqual(expected);
  for (const badge of payload.partNumbers) {
    expect(badge).toMatchObject({ width: 6, height: 4.5, leader: null });
  }
  for (const part of payload.parts) {
    expect(part).not.toHaveProperty('numberKey');
    expect(part).not.toHaveProperty('panelOf');
  }
});

it('moves a farther tall panel number above the base covering its center (EV5.2)', () => {
  const right = { type: 'end_panel', width: null };
  const synced = syncRoom(room({ walls: [wall({ runs: [
    run({ id: 'base', x: 60, width: 36, ends: { ...noEnds, right } }),
    run({ id: 'tall', cabinetTypeId: CABINET_TYPE_IDS.TALL, x: 0, width: 36, z: 4, height: 56,
      depth: 24, ends: { ...noEnds, right } }),
  ] })] }), DEFAULT_SETTINGS);
  const end = { kind: 'run', wallId: 'wall-1', runId: 'base', side: 'right' };
  const drawing = endViewDrawing(synced, end, DEFAULT_SETTINGS);
  const { byKey } = partNumbers(synced, DEFAULT_SETTINGS);
  const payload = endViewPayload(synced, { key: drawing.key, end }, 'A1', DEFAULT_SETTINGS, byKey);
  expect(payload.partNumbers).toHaveLength(2);
  for (const [key, z] of [['base:right', 19.25], ['tall:right', 38]]) {
    const panel = drawing.parts.find(({ numberKey }) => numberKey === key);
    expect(payload.partNumbers.find((badge) => badge.key === key)).toMatchObject({
      text: String(byKey.get(key)), x: panel.x + panel.width / 2, z, leader: null,
    });
  }
});

it.each(['between', 'behind'])('numbers right end legs and their panel or filler with a %s fit (EV5.2)', (fit) => {
  const settings = { ...DEFAULT_SETTINGS, runFlex: 0, shapes: [legShape()] };
  const synced = syncRoom(room({ walls: [wall({ id: 'w', x2: 96, runs: [
    run({ id: 'R', x: 30, width: 36, ends: noEnds, autoCount: false, items: [auto('cabinet')],
      endLegs: { right: { legs: 'both', front: S, back: S, fit } },
    }),
  ] })] }), settings);
  const end = { kind: 'run', wallId: 'w', runId: 'R', side: 'right' };
  const drawing = endViewDrawing(synced, end, settings);
  const { byKey } = partNumbers(synced, settings);
  const badges = endViewPartNumbers(drawing, byKey, {
    sizeOf: (text) => ({ width: text.length + 1, height: 2 }), gap: 0.5,
  });
  const numbered = drawing.parts.filter(({ kind }) => ['leg', 'end_panel', 'filler'].includes(kind));
  const keys = [...new Set(numbered.map(({ numberKey }) => numberKey))];
  expect(keys).toHaveLength(3);
  expect(badges.map(({ key }) => key)).toEqual(keys);
  for (const badge of badges) {
    expect(badge).toMatchObject({ text: String(byKey.get(badge.key)), width: badge.text.length + 1,
      height: 2, leader: null });
  }
  if (fit === 'behind') {
    const pieces = numbered.filter(({ kind }) => kind === 'filler');
    expect(pieces).toHaveLength(2);
    const largest = pieces.reduce((a, b) => a.width * a.height >= b.width * b.height ? a : b);
    const onlyFill = endViewPartNumbers(drawing, new Map([[largest.numberKey, 99]]), {
      sizeOf: () => ({ width: 2, height: 2 }), gap: 0.5,
    });
    expect(onlyFill).toEqual([{ key: largest.numberKey, text: '99', x: largest.x + largest.width / 2,
      z: largest.z + largest.height / 2, width: 2, height: 2, leader: null }]);
  }
});

it('gives a visible part a leader when another number takes its only spot (EV5.2)', () => {
  const drawing = { parts: [
    { id: 'first', numberKey: 'first', x: 0, z: 0, width: 2, height: 2, front: 1 },
    { id: 'second', numberKey: 'second', x: 0, z: 0, width: 2, height: 2, front: 1 },
  ] };
  const badges = endViewPartNumbers(drawing, new Map([['first', 1], ['second', 2]]), {
    sizeOf: () => ({ width: 6, height: 4.5 }), gap: 1.5,
  });
  expect(badges).toHaveLength(2);
  expect(badges[0]).toMatchObject({ x: 1, z: 1, leader: null });
  expect(badges[1]).toMatchObject({ text: '2', leader: { x2: 1, z2: 2 } });
});
