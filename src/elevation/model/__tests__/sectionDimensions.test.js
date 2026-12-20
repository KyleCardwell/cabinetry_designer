import { expect, it } from 'vitest';
import { fixed, room, run, wall } from '../../../test/builders.js';
import { CABINET_TYPE_IDS, DEFAULT_SETTINGS } from '../constants.js';
import { syncRoom } from '../room.js';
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
