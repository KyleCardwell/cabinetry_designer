import { expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../constants.js';
import { toDrawingPayload } from '../drawingPayload.js';
import { resolveWall, syncRoom } from '../room.js';
import { wallFrame } from '../geometry.js';
import { room, run, wall } from '../../../test/builders.js';

const settings = { ...DEFAULT_SETTINGS, runFlex: 0 };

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
  if (cut.length) {
    expect(elevation.hiddenEdges).toEqual(Object.fromEntries(cut.map((edge) => [edge, [{ bottom: 0, top: w.height }]])));
    expect(wallRow).toEqual([]);
  } else {
    expect(elevation).not.toHaveProperty('hiddenEdges');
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

it('merges cut wall edges with seam spans and keeps the right overall height (SL5.3)', () => {
  const first = wall({ id: 'A', runs: [run({ id: 'a', x: 26.5, width: 117.5 })],
    connections: { start: null, end: { wallId: 'B', endpoint: 'start' } } });
  const second = wall({ id: 'B', x1: 144, x2: 288, runs: [run({ id: 'b', x: 0, width: 138 })],
    connections: { start: { wallId: 'A', endpoint: 'end' }, end: null } });
  const r = syncRoom(room({ walls: [first, second], wallOrder: ['A', 'B'],
    combinedElevations: [{ id: 'group', on: true, faces: ['A', 'B'] }],
  }), settings);
  const [elevation] = toDrawingPayload(r, settings).elevations;
  expect(elevation).not.toHaveProperty('hiddenEdges');
  expect(elevation.faces[0].hiddenEdges.left).toEqual([{ bottom: 0, top: first.height }]);
  expect(elevation.faces[0].hiddenEdges.right.length).toBeGreaterThan(0);
  expect(elevation.faces[1].hiddenEdges.left).toEqual(elevation.faces[0].hiddenEdges.right);
  expect(elevation.dimensions.filter(({ row }) => row === 'left.outer')).toEqual([]);
  expect(elevation.dimensions.filter(({ row }) => row === 'right.outer')).toHaveLength(1);
});
