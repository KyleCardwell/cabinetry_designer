import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../constants.js';
import { toDrawingPayload } from '../drawingPayload.js';
import { resolveWall, syncRoom } from '../room.js';
import { wallFrame } from '../geometry.js';
import { room, run, wall } from '../../../test/builders.js';

const settings = { ...DEFAULT_SETTINGS, runFlex: 0 };
const kitchen = JSON.parse(readFileSync(new URL('../../../test/fixtures/kitchenSL531.json', import.meta.url), 'utf8'));

it.each([
  { name: 'both ends cut', x: 26.5, width: 60, cut: ['left', 'right'], heightSide: 'right' },
  { name: 'runs six inches from each end', x: 6, width: 132, cut: [], heightSide: 'left' },
  { name: 'a real left-end override', x: 26.5, width: 60, override: true, cut: ['right'], heightSide: 'left' },
])('exports dimensions and wall edges with $name (SL5.3)', ({ x, width, override, cut, heightSide }) => {
  const w = wall({ runs: [run({ x, width })] });
  const r = room({ walls: [w], wallOrder: [w.id] });
  if (override) w.realEnds = { [wallFrame(r, resolveWall(r, w, 'front')).leftEndpoint]: true };
  const [elevation] = toDrawingPayload(syncRoom(r, settings), settings).elevations;
  const dimensions = elevation.dimensions;
  const outer = dimensions.filter(({ row }) => row === 'lower.outer');
  const wallRow = dimensions.filter(({ row }) => row === 'wall');
  expect(elevation).not.toHaveProperty('hiddenEdges');
  if (cut.length) {
    expect(elevation.trim).toEqual(Object.fromEntries(cut.map((edge) => [edge, edge === 'left'
      ? Math.max(0, Math.min(...elevation.parts.map(({ x }) => x)) - 6)
      : Math.min(144, Math.max(...elevation.parts.map(({ x, width }) => x + width)) + 6)])));
    expect(wallRow).toEqual([]);
  } else {
    expect(elevation).not.toHaveProperty('trim');
    expect(wallRow).toMatchObject([{ start: 0, end: 144 }]);
  }
  if (cut.includes('left') && cut.includes('right')) expect(outer.some(({ kind }) => kind === 'open')).toBe(false);
  else expect(outer[0]).toMatchObject({ kind: 'open', start: 0, end: x });
  if (cut.includes('right')) expect(outer.at(-1).kind).not.toBe('open');
  else expect(outer.at(-1)).toMatchObject({ kind: 'open', start: 138, end: 144 });
  for (const edge of cut) {
    const base = edge === 'left' ? Math.min(...elevation.parts.map(({ x }) => x))
      : Math.max(...elevation.parts.map(({ x, width }) => x + width));
    const columns = dimensions.filter(({ row }) => row.startsWith(`${edge}.`));
    expect(columns.length).toBeGreaterThan(0);
    expect(columns.every((record) => record.base === base)).toBe(true);
  }
  expect(dimensions.filter(({ row }) => row === `${heightSide}.outer`)).toHaveLength(1);
  expect(dimensions.filter(({ row }) => row === `${heightSide === 'left' ? 'right' : 'left'}.outer`)).toEqual([]);
});

it('trims cut wall ends beside seam spans and keeps the right overall height (SL5.3.1)', () => {
  const first = wall({ id: 'A', runs: [run({ id: 'a', x: 26.5, width: 117.5 })],
    connections: { start: null, end: { wallId: 'B', endpoint: 'start' } } });
  const second = wall({ id: 'B', x1: 144, x2: 288, runs: [run({ id: 'b', x: 0, width: 138 })],
    connections: { start: { wallId: 'A', endpoint: 'end' }, end: null } });
  const r = syncRoom(room({ walls: [first, second], wallOrder: ['A', 'B'],
    combinedElevations: [{ id: 'group', on: true, faces: ['A', 'B'] }],
  }), settings);
  const [elevation] = toDrawingPayload(r, settings).elevations;
  expect(elevation).not.toHaveProperty('hiddenEdges');
  expect(elevation.faces[0].trim).toEqual({ left: Math.min(...elevation.parts.map(({ x }) => x)) - 6 });
  expect(elevation.faces[0].hiddenEdges).not.toHaveProperty('left');
  expect(elevation.faces[0].hiddenEdges.right.length).toBeGreaterThan(0);
  expect(elevation.faces[1].hiddenEdges.left).toEqual(elevation.faces[0].hiddenEdges.right);
  expect(elevation.dimensions.filter(({ row }) => row === 'left.outer')).toEqual([]);
  expect(elevation.dimensions.filter(({ row }) => row === 'right.outer')).toHaveLength(1);
});

it.each([
  { name: 'the blank Kitchen face before the runs', letter: 'A', wallPrefix: 'c7b41daf', edge: 'left' },
  { name: 'the free Kitchen end beyond the runs', letter: 'B', wallPrefix: '87c3081f', edge: 'right' },
  { name: 'both free ends of a single wall', single: true },
])('exports stub trims and dimension bases for $name (SL5.3.1)', ({ letter, wallPrefix, edge, single }) => {
  const source = single ? room({ walls: [wall({ runs: [run({ x: 26.5, width: 60 })] })] }) : kitchen;
  const payload = toDrawingPayload(syncRoom(source, settings), settings);
  const elevation = single ? payload.elevations[0] : payload.elevations.find((candidate) => candidate.letter === letter);
  const face = single ? elevation : elevation.faces.find(({ wallId }) => wallId.startsWith(wallPrefix));
  const dx = single ? 0 : face.dx;
  const expected = {};
  for (const side of single ? ['left', 'right'] : [edge]) {
    const end = dx + (side === 'left' ? 0 : face.length);
    const parts = elevation.parts.filter(({ x, width }) => side === 'left' ? x + width > end : x < end);
    const base = side === 'left' ? Math.min(...parts.map(({ x }) => x))
      : Math.max(...parts.map(({ x, width }) => x + width));
    const local = base - dx;
    if (!single && edge === 'left') expect(local).toBe(26.5);
    expected[side] = Math.max(0, Math.min(face.length, local + (side === 'left' ? -6 : 6)));
    expect(face.hiddenEdges?.[side]).toBeUndefined();
    const columns = elevation.dimensions.filter(({ row }) => row.startsWith(`${side}.`));
    if (single) expect(columns.length).toBeGreaterThan(0);
    expect(columns.every((record) => record.base === base)).toBe(true);
  }
  expect(face.trim).toEqual(expected);
  if (!single) expect(elevation).not.toHaveProperty('trim');
  if (single) expect(elevation).not.toHaveProperty('hiddenEdges');
  if (single || letter === 'A') {
    expect(elevation.dimensions.filter(({ row }) => row === 'left.outer')).toEqual([]);
    expect(elevation.dimensions.filter(({ row }) => row === 'right.outer')).toHaveLength(1);
  }
  if (letter === 'A') {
    expect(face.trim).toEqual({ left: 20.5 });
    expect(elevation.dimensions.filter(({ row, start, end }) =>
      ['lower.outer', 'upper.outer', 'openings'].includes(row) && start === 0 && end === 26.5)).toEqual([]);
  }
});
