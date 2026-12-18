import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { auto, room, run, wall } from '../../../test/builders.js';
import { CABINET_TYPE_IDS, DEFAULT_SETTINGS } from '../constants.js';
import { verticalChains } from '../dimensions.js';
import { endViewChains, endViewDimensions } from '../endViewDimensions.js';
import { endViewDrawing, endViewPayload } from '../endViews.js';
import { resolveWall, syncRoom } from '../room.js';
import { CABINET_STYLE_IDS } from '../styles.js';
import { E, S, legShape, noEnds } from './fixtures/legs.js';

const ends = { left: { type: 'filler' }, right: { type: 'end_panel' } };
const lower = run({ id: 'base', width: 60, ends });
const upper = run({ id: 'upper', cabinetTypeId: CABINET_TYPE_IDS.UPPER, width: 60, depth: 12,
  height: 30, z: 54, ends });
const end = { kind: 'run', wallId: 'wall-1', runId: 'base', side: 'right' };
const texts = (records, row) => records.filter((record) => record.row === row).map(({ text }) => text);
const lengths = (chain) => chain.map(({ start, end }) => end - start);

it.each([
  { kind: 'run', first: [3.75, 28.625] },
  { kind: 'wall', first: [7.5, 32.875] },
])('measures the outside of both legs around a $kind end panel (EV4)', ({ kind, first }) => {
  const settings = { ...DEFAULT_SETTINGS, runFlex: 0, shapes: [legShape()] };
  const free = kind === 'wall';
  const synced = syncRoom(room({ walls: [wall({ id: 'w', x2: 96, thickness: free ? 4.5 : 0,
    runs: [run({ id: 'R', x: free ? 0 : 30, width: 36, ends: noEnds,
      autoCount: false, items: [auto('cabinet')], anchors: { left: free, right: false },
      ...(!free ? { endLegs: { right: { legs: 'both', front: S, back: S, fit: 'between' } } } : {}),
    })], ...(free ? { endPanels: { start: { width: null }, end: null },
      endLegs: { start: { faces: { front: E }, fit: 'between', panel: {} } } } : {}),
  })] }), settings);
  const end = free ? { kind, wallId: 'w', endpoint: 'start' } : { kind, wallId: 'w', runId: 'R', side: 'right' };
  const drawing = endViewDrawing(synced, end, settings);
  const chains = endViewChains(synced, end, drawing, settings);
  expect(chains.below[0]).toEqual([{ kind: 'depth', start: first[0], end: first[1] }]);
  if (!free) {
    expect(chains.below[1]).toEqual([{ kind: 'countertop', start: 3, end: 28.625 }]);
    const records = endViewDimensions(synced, end, drawing, settings);
    expect(texts(records, 'lower.inner')).toEqual(['24 7/8']);
    expect(texts(records, 'lower.outer')).toEqual(['25 5/8']);
  }
});

describe('end view dimension chains (EV5)', () => {
  it.each([
    { name: 'a base and upper', runs: [lower, upper], below: [[3.75, 28.625], [3, 28.625]], above: [12.875],
      counterTexts: ['25 5/8'] },
    { name: 'a lone tall', runs: [run({ id: 'base', cabinetTypeId: CABINET_TYPE_IDS.TALL,
      width: 60, height: 80, ends })], below: [[3, 27.875]], above: [] },
    { name: 'a base and shorter upper with a right filler',
      runs: [lower, { ...upper, width: 57.5, ends: { ...ends, right: { type: 'filler' } } }],
      below: [[3.75, 28.625], [3, 28.625]], above: [12.875], counterTexts: ['25 5/8'],
      matchesStack: true },
    { name: 'a tall at a free wall end hiding an upper farther along',
      runs: [run({ id: 'base', cabinetTypeId: CABINET_TYPE_IDS.TALL, width: 60, height: 80,
        ends: { left: { type: 'end_panel' }, right: { type: 'filler' } }, anchors: { left: true, right: false } }),
      { ...upper, x: 70 }], end: { kind: 'wall', wallId: 'wall-1', endpoint: 'start' },
      belowDepths: [24.875], above: [], heights: { inner: [4, 80], middle: [], outer: [] } },
  ])('measures the drawn depths of $name (EV5)', ({ runs, below, belowDepths, above, counterTexts = [],
    heights, matchesStack, end: viewEnd = end }) => {
    const synced = syncRoom(room({ walls: [wall({ height: 96, runs })] }), DEFAULT_SETTINGS);
    const drawing = endViewDrawing(synced, viewEnd, DEFAULT_SETTINGS);
    const chains = endViewChains(synced, viewEnd, drawing, DEFAULT_SETTINGS);
    if (below) expect(chains.below.flat().map(({ start, end }) => [start, end])).toEqual(below);
    if (belowDepths) expect(lengths(chains.below.flat())).toEqual(belowDepths);
    expect(lengths(chains.above.flat())).toEqual(above);
    if (heights) {
      expect(Object.fromEntries(Object.entries(chains.heights.columns).map(([column, chain]) => (
        [column, lengths(chain)]
      )))).toEqual(heights);
    }
    if (matchesStack) {
      const stack = syncRoom(room({ walls: [wall({ height: 96, runs: [lower, upper] })] }), DEFAULT_SETTINGS);
      expect(chains.heights).toEqual(endViewChains(stack, end,
        endViewDrawing(stack, end, DEFAULT_SETTINGS), DEFAULT_SETTINGS).heights);
    }
    const payload = endViewPayload(synced,
      { key: drawing.key, end: viewEnd, label: 'Wall 1 end' }, 'B', DEFAULT_SETTINGS);
    expect(texts(payload.dimensions, 'lower.inner')).toEqual(['24 7/8']);
    expect(texts(payload.dimensions, 'lower.outer')).toEqual(counterTexts);
    expect(texts(payload.dimensions, 'upper.inner')).toEqual(above.length ? ['12 7/8'] : []);
  });

  it.each([CABINET_STYLE_IDS.EUROPEAN, CABINET_STYLE_IDS.INSET])(
    'measures a whole run height in cabinet style %s using the elevation chain (EV5)', (cabinetStyleId) => {
      const synced = syncRoom(room({ walls: [wall({ height: 96,
        runs: [{ ...lower, style: { cabinetStyleId } }, upper] })] }), DEFAULT_SETTINGS);
      const drawing = endViewDrawing(synced, end, DEFAULT_SETTINGS);
      const chains = endViewChains(synced, end, drawing, DEFAULT_SETTINGS);
      const view = resolveWall(synced, synced.walls[0], 'front');
      const elevation = verticalChains(synced, view,
        { lowerRun: view.runs[0], upperRun: view.runs[1] }, DEFAULT_SETTINGS, 'right');
      expect(chains.heights.side).toBe('left');
      expect(lengths(chains.heights.columns.inner).slice(0, 5)).toEqual([4, 30.5, 1.5, 18, 30]);
      expect(chains.heights.columns.inner.filter(({ kind }) => kind === 'box')).toEqual([
        { kind: 'box', start: 4, end: 34.5 }, { kind: 'box', start: 54, end: 84 },
      ]);
      expect(chains.heights.columns.inner.filter(({ start }) => start >= 84)).toEqual(
        elevation.inner.filter(({ start }) => start >= 84),
      );
      if (cabinetStyleId === CABINET_STYLE_IDS.EUROPEAN) expect(chains.heights.columns).toEqual(elevation);
      const records = endViewDimensions(synced, end, drawing, DEFAULT_SETTINGS);
      expect(texts(records, 'left.inner').slice(0, 5)).toEqual(['4', '30 1/2', '1 1/2', '18', '30']);
      expect(texts(records, 'left.middle')).toEqual(['36']);
      expect(texts(records, 'left.outer')).toEqual(['96']);
    },
  );

  it('measures the Room 9b wall end across both faces and stops heights at the cabinets (EV5)', () => {
    const stored = JSON.parse(readFileSync(new URL('./fixtures/room9b.json', import.meta.url), 'utf8'));
    const settings = { ...DEFAULT_SETTINGS, ...stored.settingsOverrides };
    const synced = syncRoom(stored, settings);
    const peninsula = synced.walls.find(({ name }) => name === 'Wall 4');
    const end = { kind: 'wall', wallId: peninsula.id, endpoint: 'end' };
    const drawing = endViewDrawing(synced, end, settings);
    const chains = endViewChains(synced, end, drawing, settings);
    expect(lengths(chains.below.flat())).toEqual([25.6875, 27.1875]);
    expect(chains.heights.side).toBe('right');
    expect(chains.heights.columns.inner.at(-1).end).toBe(30);
    expect(chains.heights.columns.outer).toEqual([]);
    const records = endViewDimensions(synced, end, drawing, settings);
    expect(texts(records, 'lower.inner')).toEqual(['25 11/16']);
    expect(texts(records, 'lower.outer')).toEqual(['27 3/16']);
    expect(texts(records, 'right.outer')).toEqual([]);
    expect(records.some(({ text }) => text === '96')).toBe(false);
  });
});
