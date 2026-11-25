import { expect, it } from 'vitest';
import { opening, room, run, wall } from '../../../test/builders.js';
import { DEFAULT_SETTINGS } from '../constants.js';
import { buildingSolids, edgeScribe, partScribe } from '../scribe.js';
import { syncRoom } from '../room.js';
import { withBuildCache } from '../buildCache.js';

const settings = { ...DEFAULT_SETTINGS, scribe: 0.5 };
const part = { wallId: 'wall-1', side: 'front', start: 117, end: 120,
  back: 0, front: 13 / 16, bottom: 4, top: 34.5, visible: 'front' };
const zero = { left: 0, right: 0, back: 0, front: 0, bottom: 0, top: 0 };
const cases = [
  { name: 'scribes a floor end panel against its wall', walls: [wall({ x2: 120 })],
    queries: [{ range: { start: 0, end: 13 / 16, front: 24.875, bottom: 0, visible: 'left' },
      amounts: { back: 0.5, bottom: 0.5 } }] },
  { name: 'scribes a filler at a square side wall',
    walls: [wall({ x2: 120 }), wall({ id: 'side', x1: 120, x2: 120, y2: 100 })],
    queries: [{ range: {}, amounts: { right: 0.5, back: 0.5 } }] },
  { name: 'uses the contact tolerance for filler clearances',
    walls: [wall({ x2: 120 }), wall({ id: 'side', x1: 120, x2: 120, y2: 100 })],
    queries: [{ range: { end: 119.75 }, amounts: { back: 0.5 } },
      { range: { end: 119 + 31 / 32 }, amounts: { right: 0.5, back: 0.5 } }] },
  { name: 'reaches the visible long corner at forty five degrees',
    walls: [wall({ x2: 120 }), wall({ id: 'side', x1: 120, x2: 220, y2: 100 })],
    queries: [{ range: {}, amounts: { right: 1.3125, back: 0.5 } }] },
  { name: 'rounds angled amounts and uses the visible short corner',
    walls: [wall({ x2: 120 }), wall({ id: 'side', x1: 120, x2: 120 + 100 * Math.tan(Math.PI / 8), y2: 100 })],
    queries: [{ range: {}, amounts: { right: 0.875, back: 0.5 } },
      { walls: [wall({ x2: 120 }), wall({ id: 'side', x1: 120, x2: 120 - 100 * Math.tan(Math.PI / 8), y2: 100 })],
        range: { end: 120 - 13 / 16 * Math.tan(Math.PI / 8) },
        amounts: { right: 0.5, back: 0.5, front: 0.5 } }] },
  { name: 'requires a pony wall to overlap the part height',
    walls: [wall({ x2: 120 }), wall({ id: 'pony', x1: 120, x2: 120, y2: 100, height: 42,
      landings: { start: { wallId: 'wall-1', side: 'front', x: 120 }, end: null } })],
    queries: [{ range: { back: 1, front: 24.875, bottom: 54, top: 84 }, amounts: {} },
      { range: { back: 1, front: 24.875, bottom: 0 }, amounts: { right: 0.5, bottom: 0.5 } }] },
  { name: 'scribes an upper at the soffit without bridging a clearance',
    walls: [wall({ x2: 120, soffits: [{ id: 'soffit', x: 0, width: 120, depth: 14, bottom: 84 }] })],
    queries: [{ range: { start: 10, end: 40, back: 1, front: 13, bottom: 54, top: 84 }, amounts: { top: 0.5 } },
      { range: { start: 10, end: 40, back: 1, front: 13, bottom: 54, top: 83.75 }, amounts: {} }] },
  { name: 'finds the recess side through its knockout',
    walls: [wall({ x2: 120, recesses: [{ id: 'recess', kind: 'recess', offsetFrom: 'left',
      offset: 20, width: 40, depth: 6, bottom: 0, height: null }] })],
    queries: [{ range: { start: 20, end: 30, back: -6, front: 0 }, amounts: { left: 0.5, back: 0.5 } },
      { walls: [wall({ x2: 120, recesses: [{ id: 'raised', kind: 'recess', offsetFrom: 'left',
        offset: 20, width: 40, depth: 6, bottom: 18, height: 30 }] })],
        range: { start: 30, end: 40, back: -6, front: -1, bottom: 18, top: 48 },
        amounts: { back: 0.5, bottom: 0.5, top: 0.5 } },
      { walls: [wall({ x2: 120, openings: [opening({ offset: 20, width: 40 })] })],
        range: { start: 30, end: 40, back: 0, front: 1, bottom: 4, top: 34.5 }, amounts: {} },
      { walls: [wall({ x2: 120, recesses: [{ id: 'projection', kind: 'projection', offsetFrom: 'left',
        offset: 20, width: 40, depth: 6, bottom: 60, height: 24 }] })],
        range: { start: 30, end: 40, back: 1, front: 5, bottom: 54, top: 60 }, amounts: { top: 0.5 } }] },
  { name: 'keeps both island faces open behind their floor panels',
    walls: [wall({ x2: 120, thickness: 0, runs: ['front', 'back'].map((side) => run({
      id: `run-${side}`, wallSide: side, z: 0, height: 34.5, depth: 13 / 16, autoCount: false,
      ends: { left: { type: 'none' }, right: { type: 'none' } },
      items: [{ id: `panel-${side}`, kind: 'panel', width: null, depth: 13 / 16 }],
    })) })],
    queries: ['front', 'back'].map((side) => ({ range: { side, start: 0, bottom: 0 }, amounts: { bottom: 0.5 } })),
    check(assembled) {
      const synced = syncRoom(assembled, settings);
      withBuildCache(() => {
        const contacts = partScribe(synced, settings);
        expect([...contacts.keys()].sort()).toEqual(['panel-back', 'panel-front']);
        for (const amounts of contacts.values()) expect(amounts).toEqual({ ...zero, bottom: 0.5 });
        expect(partScribe(synced, settings)).toBe(contacts);
        expect(buildingSolids(synced)).toEqual({ solids: [], voids: [] });
      }, synced);
    } },
];

it.each(cases)('$name (RP3)', ({ walls, queries, check }) => {
  const assembled = room({ walls });
  for (const { range, amounts, walls: queryWalls } of queries) {
    expect(edgeScribe(queryWalls ? room({ walls: queryWalls }) : assembled, settings, { ...part, ...range }))
      .toEqual({ ...zero, ...amounts });
  }
  check?.(assembled);
});
