import { expect, it } from 'vitest';
import { auto, fixed, room, run, wall } from '../../test/builders.js';
import { DEFAULT_SETTINGS } from '../../elevation/model/constants.js';
import { pickedMoldings } from '../../elevation/model/__tests__/helpers/pickedMoldings.js';
import { DEFAULT_DOOR_STYLE, DOOR_DESIGNS } from '../../elevation/model/doorStyles.js';
import { newFinishGroup } from '../../elevation/model/finishGroups.js';
import { alphaOrder } from '../alphaOrder.js';
import { reportHeader } from '../header.js';

const styles = DOOR_DESIGNS.map((design) => ({ ...DEFAULT_DOOR_STYLE, id: design.id,
  designId: design.id, thickness: design.defaults.thickness }));
const settings = { ...DEFAULT_SETTINGS, runFlex: 0, layerFinishGroups: [{ level: 'project', node: {
  finishGroups: [
    { ...newFinishGroup([], null, 'walnut'), materialId: 'mat-walnut', finish: 'Natural', grain: 'vertical' },
    { ...newFinishGroup([], null, 'ebony'), materialId: 'mat-walnut', finish: 'Ebony', grain: 'vertical' },
    { ...newFinishGroup([], null, 'paint'), materialId: 'mat-paint-grade' },
    { ...newFinishGroup([], null, 'melamine'), materialId: 'mat-textured-melamine', finish: 'Egger Nebraska Oak' },
    { ...newFinishGroup([], null, 'oak'), materialId: 'mat-white-oak', grain: 'horizontal' },
  ],
} }] };
const ends = { left: { type: 'none' }, right: { type: 'none' } };

function order(overrides, effective = settings) {
  const design = room({ doorStyles: styles, doorStyleId: 'slab-mdf', finishGroupId: 'walnut',
    boxMaterial: { materialId: 'mat-white-melamine' }, ...overrides });
  return alphaOrder(design, effective, reportHeader({ room: design, settings: effective }));
}

it.each([
  { behavior: 'orders blanks after cabinets in shipping number order', finishGroupId: 'walnut',
    input: run({ autoCount: false, items: [auto('cab')],
      ends: { left: { type: 'filler', width: 3 }, right: { type: 'end_panel' } } }),
    numbers: [2, 1, 3], lines: [
      { kind: 'part', key: 'run-1:left', groupId: 'walnut', number: 1, qty: 1, name: 'Filler',
        width: '7', height: '30 1/2', depth: '3/4', banding: 'band 2w, 1h', note: '',
        comments: ['Band 2-Widths & 1-Height'] },
      { kind: 'part', key: 'run-1:right', groupId: 'walnut', number: 3, qty: 1, name: 'REP',
        width: '25 3/8', height: '30 1/2', depth: '3/4', banding: 'band 2w, 1h', note: '',
        comments: ['Band 2-Widths & 1-Height'] },
    ] },
  { behavior: 'orders toe skin rips with the spare included', finishGroupId: 'melamine',
    input: run({ width: 120, autoCount: false, ends, items: [auto('cab')] }), numbers: [1, 2],
    lines: [{ kind: 'part', key: 'molding:toeKick', groupId: 'melamine', number: 2, qty: 3, name: 'Toe Skin',
      width: '3 7/8', height: '96', depth: '3/4', banding: null, note: '', comments: [] }] },
])('$behavior (AO6)', ({ finishGroupId, input, numbers, lines }) => {
  const result = order({ finishGroupId, walls: [wall({ runs: [input] })] });
  expect(result.lines.map(({ number }) => number)).toEqual(numbers);
  expect(result.lines[0].kind).toBe('cabinet');
  expect(result.lines.filter(({ kind }) => kind === 'part')).toEqual(lines);
  if (finishGroupId === 'walnut') {
    expect(result.setups).toHaveLength(1);
    expect(result.setups[0]).toMatchObject({ finished: { face: 'WALNUT' },
      doors: { face: 'WALNUT', edge: "Alpha's Choice" },
      panels: { face: 'WALNUT', edge: "Alpha's Choice" }, grain: 'Vertical' });
  }
  expect(result.warnings).toEqual([]);
});

it.each([
  ['paint', 'five-piece-square', 'walnut', 'Second Setup (WALNUT)', 'PAINT GRADE', 'By others', ''],
  ['walnut', 'slab-mdf', 'ebony', 'Second Setup (WALNUT - EBONY)', 'WALNUT', 'WALNUT', 'Vertical'],
])('fills sheet setups independently for %s and %s fronts (AO6)',
  (finishGroupId, doorStyleId, secondGroup, comment, firstFace, supplied, grain) => {
    const result = order({ finishGroupId, doorStyleId, walls: [wall({ runs: [
      run({ id: 'first', width: 48, autoCount: false, items: [auto('first-cab')],
        ends: { ...ends, left: { type: 'filler', width: 3 } } }),
      run({ id: 'second', x: 60, width: 48, autoCount: false, finishGroupId: secondGroup,
        doorStyleId: 'slab-mdf', items: [auto('second-cab')],
        ends: { ...ends, left: { type: 'filler', width: 3 } } }),
    ] })] });
    expect(result.setups).toHaveLength(2);
    expect(result.setups[0]).toMatchObject({ finished: { face: firstFace },
      doors: { face: supplied, edge: supplied === 'By others' ? '' : "Alpha's Choice" },
      panels: { face: supplied, edge: supplied === 'By others' ? '' : "Alpha's Choice" }, grain });
    expect(result.setups[1]).toMatchObject({ finished: { face: 'WALNUT' },
      doors: { face: 'WALNUT', edge: "Alpha's Choice" },
      panels: { face: 'WALNUT', edge: "Alpha's Choice" }, grain: 'Vertical' });
    expect(result.setups[1].box).toEqual(result.setups[0].box);
    expect(result.lines.find(({ key }) => key === 'second:left').comments[0]).toBe(comment);
    expect(result.warnings).toEqual([]);
  });

it('reports unsupported picks, wide blanks and third sheet groups once per part (AO6)', () => {
  const result = order({ walls: [wall({ runs: [
    run({ id: 'first', width: 30, top: 'crown', ends, autoCount: false, items: [auto('a')] }),
    run({ id: 'second', x: 36, width: 30, finishGroupId: 'ebony', ends,
      autoCount: false, items: [auto('b')] }),
    run({ id: 'third', x: 72, width: 54, depth: 24, finishGroupId: 'oak', ends,
      autoCount: false, items: [{ ...fixed('s', 54), kind: 'shelves', shelves: { count: 1 } }] }),
  ] })], partNumberOverrides: { 's:shelf-1': 9, 'molding:crown': 14 },
  reportParts: { 'molding:crown': { vendorId: 'alpha' },
    's:shelf-1': { banding: 'Match sample', note: '  Check grain  ' } } }, pickedMoldings(settings));
  const shelf = result.lines.find(({ key }) => key === 's:shelf-1');
  expect(shelf).toMatchObject({ height: '50', banding: 'Match sample', note: 'Check grain',
    comments: ['(WHITE OAK)', 'Match sample', 'Check grain'] });
  expect(result.warnings).toEqual(expect.arrayContaining([
    { code: 'alpha-wide-blank', message: 'Part 9: its 50" blank is wider than a 48" sheet.' },
    { code: 'alpha-unsupported-part', message: "Part 14: Crown isn't on the cabinet order; order it separately." },
    { code: 'alpha-third-sheet-material', message: 'Part 9: a third sheet material; the cabinet order form has two setups.' },
  ]));
  expect(result.warnings).toHaveLength(3);
});
