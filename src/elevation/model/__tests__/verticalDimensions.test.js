import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { elevationDimensions } from '../elevationDimensions.js';
import { syncRoom } from '../room.js';
import { normalizeElevationDocument } from '../../store/persistence.js';

const document = normalizeElevationDocument(
  JSON.parse(readFileSync(new URL('./fixtures/golden.json', import.meta.url), 'utf8')),
);
// Keep these layout anchors independent of run flex (RF3).
const settings = { ...document.settings, runFlex: 0 };
const room = (name) => syncRoom(document.rooms.find((candidate) => candidate.name === name), settings);
const vertical = (dimensions) => dimensions.filter(({ orientation }) => orientation === 'vertical');
const row = ({
  row: name, kind, start, end, base, at, text, textX, textZ,
}) => [name, kind, start, end, base, at, text, ...(textX === undefined ? [] : [textX, textZ])];

describe('SPEC-43.2 vertical elevation dimensions', () => {
  it('dimensions both wall edges as the canvas does with nothing selected, counter height between (G1 elevation A)', () => {
    const g1 = room('G1 Euro kitchen');
    const dimensions = vertical(elevationDimensions(g1, g1.walls[0], 'front', settings));
    expect(dimensions.map(row)).toEqual([
      ['left.inner', 'toe-kick', 0, 4, 0, -6, '4', -9.75, 2],
      ['left.inner', 'box', 4, 90, 0, -6, '86'],
      ['left.inner', 'molding', 90, 96, 0, -6, '6', -9.75, 93],
      ['left.outer', 'wall', 0, 96, 0, -15.75, '96'],
      ['right.inner', 'toe-kick', 0, 4, 168, 174, '4', 177.75, 2],
      ['right.inner', 'box', 4, 34.5, 168, 174, '30 1/2'],
      ['right.inner', 'countertop', 34.5, 36, 168, 174, '1 1/2', 177.75, 35.25],
      ['right.inner', 'clearance', 36, 54, 168, 174, '18'],
      ['right.inner', 'box', 54, 90, 168, 174, '36'],
      ['right.inner', 'molding', 90, 96, 168, 174, '6', 177.75, 93],
      ['right.middle', 'counter-height', 0, 36, 168, 183.75, '36'],
      ['right.outer', 'wall', 0, 96, 168, 189.75, '96'],
    ]);
  });

  it('stacks moved text in levels and moves the next column out for them (G2 elevation A, face frame)', () => {
    const g2 = room('G2 Face frame kitchen');
    expect(vertical(elevationDimensions(g2, g2.walls[0], 'front', settings))
      .filter(({ row: name }) => name.startsWith('left.')).map(row)).toEqual([
      ['left.inner', 'toe-kick', 0, 4, 0, -6, '4', -9.75, 2],
      ['left.inner', 'frame', 4, 5.75, 0, -6, '1 3/4', -13.5, 4.875],
      ['left.inner', 'frame-opening', 5.75, 67, 0, -6, '61 1/4'],
      ['left.inner', 'frame', 67, 69, 0, -6, '2', -9.75, 68],
      ['left.inner', 'frame-opening', 69, 88.25, 0, -6, '19 1/4'],
      ['left.inner', 'frame', 88.25, 90, 0, -6, '1 3/4', -9.75, 89.125],
      ['left.inner', 'molding', 90, 96, 0, -6, '6', -13.5, 93],
      ['left.outer', 'wall', 0, 96, 0, -19.5, '96'],
    ]);
  });

  it('leaves out a column that only repeats the wall height (G1 island, a bare wall in G3)', () => {
    const g1 = room('G1 Euro kitchen');
    expect(vertical(elevationDimensions(g1, g1.walls[3], 'back', settings)).map(row)).toEqual([
      ['left.inner', 'toe-kick', 0, 4, 0, -6, '4', -9.75, 2],
      ['left.inner', 'box', 4, 34.5, 0, -6, '30 1/2'],
      ['left.inner', 'countertop', 34.5, 36, 0, -6, '1 1/2', -9.75, 35.25],
      ['left.outer', 'wall', 0, 36, 0, -15.75, '36'],
      ['right.inner', 'toe-kick', 0, 4, 91.5, 97.5, '4', 101.25, 2],
      ['right.inner', 'box', 4, 34.5, 91.5, 97.5, '30 1/2'],
      ['right.inner', 'countertop', 34.5, 36, 91.5, 97.5, '1 1/2', 101.25, 35.25],
      ['right.outer', 'wall', 0, 36, 91.5, 107.25, '36'],
    ]);
    const g3 = room('G3 Bath alcove');
    expect(vertical(elevationDimensions(g3, g3.walls[0], 'front', settings)).map(row)).toEqual([
      ['left.outer', 'wall', 0, 96, 0, -6, '96'],
      ['right.outer', 'wall', 0, 96, 30, 36, '96'],
    ]);
  });

  it('spaces columns by the plot scale (G1 elevation B at 1/4" = 1\'-0")', () => {
    const g1 = room('G1 Euro kitchen');
    const dimensions = vertical(elevationDimensions(g1, g1.walls[1], 'front', { ...settings, plotScale: 48 }));
    // 12" apart at 1:48, plus 7 1/2" for each of two levels of moved text in each inner column.
    expect([...new Set(dimensions.map(({ row: name, at }) => `${name} ${at}`))]).toEqual([
      'left.inner -12', 'left.middle -39', 'left.outer -51',
      'right.inner 132', 'right.middle 159', 'right.outer 171',
    ]);
    expect(dimensions.filter(({ textX }) => textX !== undefined).map(({ text, textX, textZ }) => [text, textX, textZ]))
      .toEqual([
        ['4', -19.5, 2], ['30 1/2', -19.5, 19.25], ['1 1/2', -27, 35.25], ['18', -19.5, 45], ['6', -19.5, 93],
        ['4', 139.5, 2], ['30 1/2', 139.5, 19.25], ['1 1/2', 147, 35.25], ['18', 139.5, 45], ['6', 139.5, 93],
      ]);
  });
});
