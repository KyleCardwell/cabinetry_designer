import { expect, it } from 'vitest';
import { auto, room, run, wall } from '../../test/builders.js';
import { DEFAULT_SETTINGS } from '../../elevation/model/constants.js';
import { DEFAULT_DOOR_STYLE, DOOR_DESIGNS } from '../../elevation/model/doorStyles.js';
import { newFinishGroup } from '../../elevation/model/finishGroups.js';
import { doorCheckIn } from '../doorCheckIn.js';

const styles = DOOR_DESIGNS.map((design) => ({ ...DEFAULT_DOOR_STYLE, id: design.id,
  designId: design.id, thickness: design.defaults.thickness }));
const settings = { ...DEFAULT_SETTINGS, runFlex: 0, layerFinishGroups: [{ level: 'project', node: {
  finishGroups: [
    { ...newFinishGroup([], null, 'walnut'), materialId: 'mat-walnut', finish: 'Natural', grain: 'vertical' },
    { ...newFinishGroup([], null, 'ebony'), materialId: 'mat-walnut', finish: 'Ebony', grain: 'vertical' },
    { ...newFinishGroup([], null, 'paint'), materialId: 'mat-paint-grade', finish: 'Natural' },
    { ...newFinishGroup([], null, 'oak'), materialId: 'mat-white-oak', finish: 'Natural', grain: 'vertical' },
    { ...newFinishGroup([], null, 'oak-horizontal'), materialId: 'mat-white-oak', finish: 'Natural', grain: 'horizontal' },
    { ...newFinishGroup([], null, 'melamine'), materialId: 'mat-textured-melamine', finish: 'Egger Nebraska Oak' },
  ],
} }] };
const ends = { left: { type: 'filler', width: 3 }, right: { type: 'end_panel' } };
const filler = [1, '7 x 30 1/2', ['band 2w, 1h'], 'Filler'];
const doors = Array.from({ length: 2 }, () => [2, '57 31/32 x 30 1/8', [], 'Door']);
const panel = [3, '25 3/8 x 30 1/2', ['band 2w, 1h'], 'End Panel'];

it.each([
  { behavior: 'lists veneer blanks and each door', finishGroupId: 'walnut', expected: [filler, ...doors, panel] },
  { behavior: 'leaves paint grade fillers off', finishGroupId: 'paint', expected: [...doors, panel] },
  { behavior: 'leaves stock hardwood vertical fillers off', finishGroupId: 'oak', expected: [...doors, panel] },
  { behavior: 'includes stock hardwood horizontal filler blanks', finishGroupId: 'oak-horizontal',
    expected: [filler, ...doors, panel] },
  { behavior: 'lists five-piece doors and panels with their order notes', finishGroupId: 'walnut',
    doorStyleId: 'five-piece-square', expected: [...doors,
      [3, '25 3/8 x 30 1/2', ['do not sand edges', '3 1/2" RS'], 'End Panel']] },
  { behavior: 'lists all three toe skin rips', finishGroupId: 'melamine', rips: true },
  { behavior: 'leaves shop-built panels off', finishGroupId: 'walnut',
    reportParts: { 'run-1:right': { vendorId: 'shop' } }, expected: [filler, ...doors] },
])('$behavior (DC1)', ({ finishGroupId, doorStyleId = 'slab-mdf', reportParts, rips, expected }) => {
  const design = room({ doorStyles: styles, doorStyleId, finishGroupId, reportParts,
    walls: [wall({ runs: [run({ autoCount: false, items: [auto('cab')],
      ends: rips ? { left: { type: 'none' }, right: { type: 'none' } } : ends })] })] });
  const result = doorCheckIn(design, settings);
  expect(result.pages).toHaveLength(1);
  const lines = result.pages[0].lines;
  if (rips) {
    expect(lines.filter(({ number }) => number === 2)
      .map(({ number, size, notes, type }) => [number, size, notes, type]))
      .toEqual(Array.from({ length: 3 }, () => [2, '3 7/8 x 96', [], 'Toe Skin']));
    expect(lines.filter(({ type }) => type === 'Door')).toHaveLength(2);
    expect(lines).toHaveLength(5);
  } else {
    expect(lines.map(({ number, size, notes, type }) => [number, size, notes, type])).toEqual(expected);
  }
  expect(new Set(lines.map(({ key }) => key)).size).toBe(lines.length);
  expect(result.warnings).toEqual([]);
});

it('orders finish pages with the room first and keeps typed notes after shipping banding (DC1)', () => {
  const design = room({ doorStyles: styles, doorStyleId: 'slab-mdf', finishGroupId: 'walnut',
    walls: [wall({ runs: [
      run({ id: 'second', width: 48, finishGroupId: 'ebony', autoCount: false, items: [auto('second-cab')], ends }),
      run({ id: 'first', x: 60, width: 48, autoCount: false, items: [auto('first-cab')], ends }),
    ] })], reportParts: { 'second:left': { note: '  Check grain  ' } } });
  const result = doorCheckIn(design, settings);
  expect(result.pages.map(({ groupId, wood, finish }) => [groupId, wood, finish])).toEqual([
    ['walnut', 'WALNUT - VERTICAL GRAIN', 'NATURAL'], ['ebony', 'WALNUT - VERTICAL GRAIN', 'EBONY'],
  ]);
  expect(result.pages.map(({ lines }) => lines.map(({ number }) => number))).toEqual([[4, 5, 5, 6], [1, 2, 2, 3]]);
  expect(result.pages[1].lines[0]).toMatchObject({ size: '7 x 30 1/2', notes: ['band 2w, 1h', 'Check grain'] });
  expect(result.warnings).toEqual([]);
});
