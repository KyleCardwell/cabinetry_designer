import { expect, it } from 'vitest';
import { fixed, room, run, wall } from '../../../test/builders.js';
import { CABINET_TYPE_IDS, DEFAULT_SETTINGS } from '../constants.js';
import { syncRoom } from '../room.js';
import { endViewChains } from '../endViewDimensions.js';
import { endViewDrawing } from '../endViews.js';
import { S, legShape } from './fixtures/legs.js';
import { sectionChains } from '../sectionDimensions.js';
import { sectionDrawing, sectionPayload } from '../sectionDrawing.js';
import { CABINET_STYLE_IDS } from '../styles.js';
import { goldenRooms } from './helpers/goldenRooms.js';

const settings = { ...DEFAULT_SETTINGS, runFlex: 0 };
const ends = { left: { type: 'none' }, right: { type: 'none' } };
const base = run({ id: 'base', width: 72, ends, autoCount: false,
  items: [fixed('b1', 24), fixed('b2', 48)] });
const upper = run({ id: 'upper', cabinetTypeId: CABINET_TYPE_IDS.UPPER, width: 60,
  z: 54, height: 30, depth: 12, ends, autoCount: false, items: [fixed('u1', 60)] });
const short = run({ id: 'base', width: 72, ends, autoCount: false,
  items: [{ ...fixed('b1', 24), top: { source: 'manual', value: 6 } }, fixed('b2', 48)] });
const back = run({ id: 'back', x: 72, width: 72, depth: 12, wallSide: 'back', ends,
  autoCount: false, items: [fixed('back-cabinet', 72)] });
const section = { id: 'cut', wallId: 'wall-1', from: 'left', value: 12, look: 'right' };
const lengths = (chain) => chain.map(({ start, end }) => end - start);
const columns = (heights) => ['inner', 'middle', 'outer'].map((name) => lengths(heights.columns[name]));
const normal = [[4, 30.5, 1.5, 18, 30, 12], [36], [96]];
const baseOnly = [[4, 30.5, 1.5, 60], [36], [96]];

it.each([
  { name: 'a base and upper', runs: [base, upper], below: [[24.875], [25.625]], above: [[12.875], []],
    spans: [[4.5, 29.375], [4.5, 30.125]], heights: normal },
  { name: 'a cut looking left', runs: [base, upper], look: 'left',
    below: [[24.875], [25.625]], above: [[12.875], []],
    spans: [[3.75, 28.625], [3, 28.625]], heights: normal, side: 'left' },
  { name: 'the shorter cabinet at the cut', runs: [short], below: [[24.875], [25.625]],
    heights: [[4, 24.5, 6, 1.5, 60], [36], [96]] },
  { name: 'the full cabinet beside the shorter one', runs: [short], value: 48,
    below: [[24.875], [25.625]], heights: baseOnly },
  { name: 'a countertop across an open cabinet space', runs: [run({ id: 'base', width: 72,
    ends, autoCount: false, items: [fixed('a', 24), { id: 'open', kind: 'void', width: 24 }, fixed('b', 24)] }), upper],
    value: 36, below: [[], [25.625]], above: [[12.875], []],
    heights: [[34.5, 1.5, 18, 30, 12], [36], [96]] },
  { name: 'inset frames including the upper drop',
    runs: [base, upper].map((run) => ({ ...run, style: { cabinetStyleId: CABINET_STYLE_IDS.INSET } })),
    below: [[24.8125], [25.5625]], above: [[12.8125], []],
    heights: [[4, 30.5, 1.5, 17.25, 30.75, 12], [36], [96]] },
  { name: 'an upper without a base', runs: [upper], below: [[12.875], []],
    heights: [[54, 30, 12], [], [96]] },
  { name: 'equal heights on both faces', runs: [base, back],
    below: [[12.875, 24.875], [13.625, 25.625]],
    spans: [[3.75, 16.625], [21.125, 46], [3, 16.625], [21.125, 46.75]], heights: baseOnly },
  { name: 'only the opposite face cut', runs: [back], below: [[12.875], [13.625]],
    heights: baseOnly, side: 'left' },
  { name: 'a joined island countertop', runs: [base, { ...back, x: 0 }], island: true,
    below: [[12.875, 24.875], [39.25]],
    counterSpan: [3, 42.25], heights: [[4, 30.5, 1.5], [36], []] },
  { name: 'a raised island back', runs: [base, { ...back, x: 0, height: 36.5 }], island: true,
    below: [[12.875, 24.875], [13.625, 25.625]], heights: [[4, 30.5, 1.5], [36], []],
    other: [[4, 36.5, 1.5], [42], []] },
])('measures $name from its cut parts (EV6.2)', ({ runs, below, above = [[], []], heights,
  spans, counterSpan, value = 12, look = 'right', side = 'right', island, other }) => {
  const subject = syncRoom(room({ walls: [wall({ x2: island ? 72 : 144,
    thickness: island ? 0 : 4.5, height: island ? 34.5 : 96, runs })] }), settings);
  const cut = { ...section, value: island ? 36 : value, look };
  const drawing = sectionDrawing(subject, cut, settings);
  const chains = sectionChains(subject, cut, drawing, settings);
  expect(chains.below.map(lengths)).toEqual(below);
  expect(chains.above.map(lengths)).toEqual(above);
  if (spans) expect(chains.below.flat().map(({ start, end }) => [start, end])).toEqual(spans);
  if (counterSpan) expect(chains.below[1].map(({ start, end }) => [start, end])).toEqual([counterSpan]);
  expect(chains.heights.side).toBe(side);
  expect(columns(chains.heights)).toEqual(heights);
  if (other) {
    expect(chains.otherHeights.side).toBe('left');
    expect(columns(chains.otherHeights)).toEqual(other);
  } else expect(chains.otherHeights).toBeUndefined();
  const payload = sectionPayload(subject, cut, 1, settings);
  expect(payload).not.toHaveProperty('faces');
  for (const [row, chain] of [
    ['lower.inner', chains.below[0]], ['lower.outer', chains.below[1]],
    ['upper.inner', chains.above[0]], ['upper.outer', chains.above[1]],
    ...[chains.heights, chains.otherHeights].filter(Boolean).flatMap(({ side, columns }) => (
      Object.entries(columns).map(([name, chain]) => [`${side}.${name}`, chain])
    )),
  ]) {
    expect(payload.dimensions.filter((record) => record.row === row).map(({ start, end }) => ({ start, end })))
      .toEqual(chain.map(({ start, end }) => ({ start, end })));
  }
});

it('measures the light rail and box in golden room N1 at the cut (EV6.2)', () => {
  const loaded = goldenRooms().find(({ key }) => key === 'N1').load();
  const subject = syncRoom(loaded.room, loaded.settings);
  const host = subject.walls.find(({ runs }) => runs.some((run) => run.wallSide !== 'back'
    && run.cabinetTypeId === CABINET_TYPE_IDS.UPPER && run.bottom?.some(({ kind }) => kind === 'light_rail')));
  const upper = host.runs.find((run) => run.wallSide !== 'back'
    && run.cabinetTypeId === CABINET_TYPE_IDS.UPPER && run.bottom?.some(({ kind }) => kind === 'light_rail'));
  const cut = { ...section, wallId: host.id, value: upper.x + upper.width / 2 };
  const drawing = sectionDrawing(subject, cut, loaded.settings);
  const chains = sectionChains(subject, cut, drawing, loaded.settings);
  expect(columns(chains.heights)).toEqual([[4, 30.5, 1.5, 18, 1.5, 34.5, 6], [36], [96]]);
});

it.each([
  { name: 'a soffit on the line', runs: [base, upper],
    soffits: [{ id: 'soffit', x: 0, width: 24, depth: 36, bottom: 90, molding: 'none' }],
    below: [[24.875], [25.625]], above: [[12.875], []],
    heights: [[4, 30.5, 1.5, 18, 30, 6, 6], [36], [96]] },
  { name: 'a box raised above its toe kick', runs: [run({ id: 'base', width: 72, ends,
    autoCount: false, items: [{ ...fixed('b1', 24), bottom: { source: 'manual', value: 6 } }, fixed('b2', 48)] })],
    below: [[24.875], [25.625]], above: [[], []], heights: [[4, 6, 24.5, 1.5, 60], [36], [96]] },
  { name: 'stacked uppers with different depths', runs: [base, upper,
    run({ id: 'high', cabinetTypeId: CABINET_TYPE_IDS.UPPER, z: 84, height: 6, width: 60,
      depth: 10, ends, autoCount: false, items: [fixed('high-cabinet', 60)] })],
    below: [[24.875], [25.625]], above: [[12.875], [10.875]],
    heights: [[4, 30.5, 1.5, 18, 30, 6, 6], [36], [96]] },
])('measures $name in the section chains and payload (EV6.2)', ({ runs, soffits = [], below, above, heights }) => {
  const subject = syncRoom(room({ walls: [wall({ thickness: 4.5, height: 96, runs, soffits })] }), settings);
  const chains = sectionChains(subject, section, sectionDrawing(subject, section, settings), settings);
  expect(chains.below.map(lengths)).toEqual(below);
  expect(chains.above.map(lengths)).toEqual(above);
  expect(columns(chains.heights)).toEqual(heights);
  if (above[1].length) expect(sectionPayload(subject, section, 1, settings).dimensions
    .filter(({ row }) => row === 'upper.outer').map(({ text }) => text)).toEqual(['10 7/8']);
});

const openBase = run({ id: 'base', x: 48, width: 36,
  ends: { left: { type: 'end_panel' }, right: ends.right },
  autoCount: false, items: [fixed('base-cabinet', 36)] });
const openTall = run({ id: 'tall', cabinetTypeId: CABINET_TYPE_IDS.TALL,
  x: 108, width: 36, z: 4, height: 80, depth: 24, ends,
  autoCount: false, items: [fixed('tall-cabinet', 36)] });
const tallOpening = run({ id: 'tall', cabinetTypeId: CABINET_TYPE_IDS.TALL, width: 72,
  z: 4, height: 80, depth: 24, ends, autoCount: false,
  items: [{ ...fixed('t1', 24), insideEnds: { right: 'none' } },
    { id: 'open', kind: 'void', width: 24 },
    { ...fixed('t2', 24), insideEnds: { left: 'none' } }] });

it.each([
  { name: 'the nearest base instead of the tall behind it', runs: [openBase, openTall], value: 24,
    below: [[24.875], [25.625]], spans: [[4.5, 29.375]], heights: baseOnly, matchesEnd: true },
  { name: 'a plain end looking left', runs: [openBase, openTall], value: 96, look: 'left', side: 'left',
    below: [[24.875], [25.625]], spans: [[3.75, 28.625]], heights: baseOnly },
  { name: 'only the wall looking away', runs: [openBase, openTall], value: 24, look: 'left', side: 'left',
    below: [[], []], heights: [[], [], [96]] },
  { name: 'both island ends and their joined countertop', island: true, value: 24,
    runs: [run({ ...openBase, width: 72, items: [fixed('front-cabinet', 72)] }),
      { ...back, x: 0 }], below: [[12.875, 24.875], [39.25]],
    heights: [[4, 30.5, 1.5], [36], []] },
  { name: 'the tall beside an opening', runs: [tallOpening], value: 36,
    below: [[24.875], []], heights: [[4, 80, 12], [], [96]] },
  { name: 'the outside of both legs around a fitted panel', value: 12, legs: true,
    runs: [run({ id: 'base', x: 30, width: 36, ends, autoCount: false, items: [fixed('b1', 36)],
      endLegs: { left: { legs: 'both', front: S, back: S, fit: 'between' },
        right: { legs: 'both', front: S, back: S, fit: 'between' } } })],
    below: [[24.875], [25.625]], spans: [[4.5, 29.375]], heights: baseOnly },
])('measures $name in open space (EV6.2)', ({ runs, value, look = 'right', side = 'right',
  island, legs, below, spans, heights, matchesEnd }) => {
  const options = legs ? { ...settings, shapes: [legShape()] } : settings;
  const subject = syncRoom(room({ walls: [wall({ x2: island ? 120 : 144,
    thickness: island ? 0 : 4.5, height: island ? 34.5 : 96, runs })] }), options);
  const cut = { ...section, value, look };
  const chains = sectionChains(subject, cut, sectionDrawing(subject, cut, options), options);
  expect(chains.below.map(lengths)).toEqual(below);
  expect(chains.above).toEqual([[], []]);
  if (spans) expect(chains.below[0].map(({ start, end }) => [start, end])).toEqual(spans);
  expect(chains.heights.side).toBe(side);
  expect(columns(chains.heights)).toEqual(heights);
  expect(chains.otherHeights).toBeUndefined();
  if (matchesEnd) {
    const end = { kind: 'run', wallId: 'wall-1', runId: 'base', side: 'left' };
    expect(chains.heights).toEqual(endViewChains(subject, end, endViewDrawing(subject, end, options), options).heights);
  }
  expect(sectionPayload(subject, cut, 1, options).dimensions.length).toBeGreaterThan(0);
});

it.each([
  { name: 'a seen base opposite a cut raised back', value: 24, height: 34.5,
    runs: [run({ ...openBase, width: 72, items: [fixed('front-cabinet', 72)] }),
      { ...back, height: 36.5 }], below: [[12.875, 24.875], [13.625, 25.625]],
    heights: [[4, 30.5, 1.5], [36], []], other: [[4, 36.5, 1.5], [42], []] },
  { name: 'one wall end panel across both faces', value: 0, height: 34.5,
    endPanels: { start: { width: null }, end: null },
    runs: [run({ id: 'base', width: 120, ends, anchors: { left: true, right: false },
      autoCount: false, items: [fixed('front-cabinet', 120)] }),
    run({ id: 'back', width: 120, depth: 12, wallSide: 'back', ends,
      anchors: { left: false, right: true }, autoCount: false, items: [fixed('back-cabinet', 120)] })],
    below: [[37.75], [39.25]], heights: [[4, 30.5, 1.5], [36], []] },
  { name: 'the shorter cabinet beside an opening', value: 36, height: 96,
    runs: [run({ ...tallOpening, items: [
      { ...fixed('t1', 24), insideEnds: { right: 'none' } },
      { id: 'open', kind: 'void', width: 24 },
      { ...fixed('t2', 24), insideEnds: { left: 'none' }, top: { source: 'manual', value: 6 } },
    ] })],
    below: [[24.875], []], heights: [[4, 74, 18], [], [96]] },
])('measures $name with each face and column resolved separately (EV6.2)', ({ runs, value,
  height, endPanels, below, heights, other }) => {
  const subject = syncRoom(room({ walls: [wall({ x2: 120, thickness: height === 96 ? 4.5 : 0,
    height, runs, ...(endPanels ? { endPanels } : {}) })] }), settings);
  const cut = { ...section, value };
  const chains = sectionChains(subject, cut, sectionDrawing(subject, cut, settings), settings);
  expect(chains.below.map(lengths)).toEqual(below);
  expect(columns(chains.heights)).toEqual(heights);
  expect(chains.heights.side).toBe('right');
  if (other) {
    expect(columns(chains.otherHeights)).toEqual(other);
    expect(chains.otherHeights.side).toBe('left');
  } else expect(chains.otherHeights).toBeUndefined();
});

it('measures the cabinet envelope when the cut has no top or bottom (EV7)', () => {
  const subject = syncRoom(room({ walls: [wall({ thickness: 4.5, height: 96, runs: [
    run({ ...base, items: [{ ...fixed('b1', 24), box: { top: 'none', bottom: 'none' },
      interior: { shelves: { count: 0 } } }, fixed('b2', 48)] }), upper,
  ] })] }), settings);
  const drawing = sectionDrawing(subject, section, settings);
  const chains = sectionChains(subject, section, drawing, settings);
  expect(chains.below.map(lengths)).toEqual([[24.875], [25.625]]);
  expect(chains.below[0]).toEqual([{ kind: 'depth', start: 4.5, end: 29.375 }]);
  expect(chains.above.map(lengths)).toEqual([[12.875], []]);
  expect(columns(chains.heights)).toEqual(normal);
});
