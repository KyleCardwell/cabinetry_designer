import { expect, it } from 'vitest';
import { cutEnds, resolveWall, wallFrame } from '../index.js';
import { cloneRoom } from '../roomClone.js';
import { isRoom } from '../../store/documentValidation.js';
import { room, run, wall } from '../../../test/builders.js';

it.each([
  { name: 'distant runs', runs: [run({ x: 26.5, width: 60 })], expected: { left: true, right: true } },
  { name: 'runs exactly six inches from each end', runs: [run({ x: 6, width: 132 })], expected: { left: false, right: false } },
  { name: 'a real-end override', runs: [run({ x: 26.5, width: 60 })], override: true, expected: { left: false, right: true } },
  { name: 'a blank face', runs: [], expected: { left: false, right: false } },
])('classifies cut-off ends with $name (SL5.3)', ({ runs, override, expected }) => {
  const w = wall({ runs });
  const r = room({ walls: [w], wallOrder: [w.id] });
  const view = resolveWall(r, w, 'front');
  if (override) w.realEnds = { [wallFrame(r, view).leftEndpoint]: true };

  expect(cutEnds(r, view)).toEqual(expected);
  if (override) {
    expect(cutEnds(r, view, { ignoreOverride: true })).toEqual({ left: true, right: true });
  }
});

it('keeps paneled and connected ends real (SL5.3)', () => {
  const w = wall({ runs: [run({ x: 26.5, width: 60 })] });
  const neighbor = wall({ id: 'wall-2', x1: 144, x2: 288,
    connections: { start: { wallId: w.id, endpoint: 'end' }, end: null } });
  w.connections.end = { wallId: neighbor.id, endpoint: 'start' };
  w.endPanels.start = { width: null };
  const r = room({ walls: [w, neighbor], wallOrder: [w.id, neighbor.id] });

  expect(cutEnds(r, resolveWall(r, w, 'front'))).toEqual({ left: false, right: false });

  w.realEnds = { end: true };
  const copy = cloneRoom(r);
  expect({ valid: isRoom(r), realEnds: copy.walls[0].realEnds,
    cloned: copy.walls[0].realEnds !== w.realEnds }).toEqual({
    valid: true, realEnds: { end: true }, cloned: true,
  });
});
