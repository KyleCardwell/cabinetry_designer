import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { cutEnds, faceCutEnds, resolveWall, wallFrame } from '../index.js';
import { DEFAULT_SETTINGS } from '../constants.js';
import { cloneRoom } from '../roomClone.js';
import { syncRoom } from '../room.js';
import { isRoom } from '../../store/documentValidation.js';
import { room, run, wall } from '../../../test/builders.js';

const kitchen = JSON.parse(readFileSync(new URL('../../../test/fixtures/kitchenSL531.json', import.meta.url), 'utf8'));

it.each([
  { name: 'a blank face before distant runs', wallPrefix: 'c7b41daf', expected: { left: true, right: false } },
  { name: 'a face joined at both ends', wallPrefix: 'e07596b9', expected: { left: false, right: false } },
  { name: 'a free right end beyond the runs', wallPrefix: '87c3081f', expected: { left: false, right: true } },
  { name: 'a real-end override on the blank face', wallPrefix: 'c7b41daf', override: true, expected: { left: false, right: false } },
])('judges combined cut-off ends with $name (SL5.3.1)', ({ wallPrefix, override, expected }) => {
  const r = syncRoom(kitchen, { ...DEFAULT_SETTINGS });
  const w = r.walls.find((candidate) => candidate.id.startsWith(wallPrefix));
  if (override) w.realEnds = { [wallFrame(r, resolveWall(r, w, 'front')).leftEndpoint]: true };

  expect(faceCutEnds(r, w, 'front')).toEqual(expected);
  if (override) {
    expect(faceCutEnds(r, w, 'front', { ignoreOverride: true })).toEqual({ left: true, right: false });
  }
});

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
