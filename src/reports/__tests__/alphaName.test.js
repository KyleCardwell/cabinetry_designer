import { describe, expect, it } from 'vitest';
import { auto, room, run, wall } from '../../test/builders.js';
import { DEFAULT_SETTINGS } from '../../elevation/model/constants.js';
import { newAccessory } from '../../elevation/model/accessories.js';
import { newShape } from '../../elevation/model/libraryShapes.js';
import { partNumbers } from '../../elevation/model/partNumbers.js';
import { alphaName, alphaNameFor, alphaSeries } from '../alphaName.js';
import { shippingList } from '../shippingList.js';

// Face-layout coordinates increase upward; faces sharing a top edge form one row.
const front = (type, z, height, x = 0, width = 12, action) =>
  ({ type, z, height, x, width, ...(action ? { action } : {}) });
const threeRows = [front('drawer_front', 20, 10), front('drawer_front', 10, 10),
  front('drawer_front', 0, 10)];
const doors = [front('pair_door', 0, 20, 0), front('pair_door', 0, 20, 12)];
const topDrawer = [front('drawer_front', 20, 10, 0, 24), ...doors];

describe('Alpha cabinet names', () => {
  it.each([
    ['three drawer rows', { height: 30.5, depth: 24 }, { faces: threeRows }, 'B3D'],
    ['shallow three drawer rows', { height: 28.5, depth: 19 }, { faces: threeRows }, 'E3D'],
    ['top drawer and roll-out', { height: 30.5, depth: 24 },
      { faces: topDrawer, rollouts: 1 }, 'BTD/RO'],
    ['sink with paired false fronts', { height: 30.5, depth: 24 },
      { faces: [front('false_front', 20, 10), front('false_front', 20, 10, 12), ...doors],
        purpose: 'sink', sinkMount: 'undermount' }, 'BS2FF/Apron'],
    ['shallow sink with one door', { height: 28.5, depth: 19 },
      { faces: [front('door', 0, 28.5)], purpose: 'sink', sinkMount: 'undermount' }, 'ESU/Apron'],
    ['floor box in a tall run', { height: 12.5, depth: 19, onTallRun: true },
      { faces: [front('drawer_front', 0, 12.5), front('drawer_front', 0, 12.5, 12)] }, 'B1D'],
    ['split top drawer row', { height: 30.5, depth: 24 },
      { faces: [...threeRows, front('drawer_front', 20, 10, 12)] }, 'B3D/2TD'],
    ['open tall blind on the right', { listedTypeId: 3, height: 95, depth: 24 },
      { faces: [], blindSide: 'right' }, 'T/BCR'],
    ['upper corner', { listedTypeId: 2 }, { faces: [], corner: 90 }, 'W/90C'],
    ['hanging base with pair doors', { hanging: true }, { faces: doors }, 'HU'],
    ['desk height top drawer', { height: 24.5, depth: 24 }, { faces: topDrawer }, 'DTD'],
    ['trash pull-out door', { height: 30.5, depth: 24 },
      { faces: [front('door', 0, 30.5, 0, 17, 'pullout')], purpose: 'trash' }, 'BU'],
  ])('names %s (AO3)', (_label, dimensions, layout, expected) => {
    const series = alphaSeries({ listedTypeId: 1, ...dimensions });
    expect(alphaName({ series, ...layout })).toBe(expected);
  });

  it('selects series at the ordered box cutoffs (AO3)', () => {
    for (const [input, expected] of [
      [{ height: 26, depth: 22.5 }, 'D'],
      [{ height: 26.0625, depth: 22.5 }, 'B'],
      [{ height: 27.5, depth: 22.4375 }, 'V'],
      [{ height: 27.5625, depth: 22.4375 }, 'E'],
      [{ height: 12.5, depth: 19, onTallRun: true, hanging: true }, 'B'],
      [{ height: 95, depth: 24, listedTypeId: 3, onTallRun: true }, 'T'],
    ]) expect(alphaSeries({ listedTypeId: 1, ...input }), JSON.stringify(input)).toBe(expected);
  });

  it('names top rows and applies specialty precedence and suffix order (AO3)', () => {
    const leftDrawers = [front('drawer_front', 20, 10, 0, 6), front('drawer_front', 10, 10, 0, 6)];
    const rightDrawers = [front('drawer_front', 20, 10, 18, 6), front('drawer_front', 10, 10, 18, 6),
      front('drawer_front', 0, 10, 18, 6)];
    for (const [label, input, expected] of [
      ['shared top edges', { faces: [front('drawer_front', 25, 5), front('drawer_front', 20, 10, 12)] }, 'B1D'],
      ['separate top edges', { faces: [front('drawer_front', 0, 10), front('drawer_front', 0, 20, 12)] }, 'B2D'],
      ['wide top row', { faces: [...threeRows, front('drawer_front', 20, 10, 12),
        front('drawer_front', 20, 10, 24)] }, 'B3D/2TD'],
      ['false front over a panel', { faces: [front('false_front', 20, 10), front('panel', 0, 20)] }, 'BTD'],
      ['two drawers over doors', { faces: [...topDrawer, front('drawer_front', 20, 10, 12)] }, 'B2TD'],
      ['two drawer rows over doors', { faces: [front('drawer_front', 30, 5), ...topDrawer] }, 'BTD'],
      ['doors over drawers', { faces: [front('door', 20, 10), front('drawer_front', 0, 20)] }, 'BU'],
      ['open box', { faces: [front('open', 0, 30)] }, 'BU'],
      ['file drawers', { faces: [...threeRows, front('drawer_front', 20, 10, 12)], purpose: 'file' }, 'B3DF/2TD'],
      ['left sink drawers', { faces: [front('false_front', 20, 10, 6, 18), ...leftDrawers],
        purpose: 'sink' }, 'BSFF/S2DL/Apron'],
      ['right sink drawers', { faces: [front('false_front', 20, 10, 0, 18), ...rightDrawers],
        purpose: 'sink', sinkMount: 'drop-in' }, 'BSFF/S3DR'],
      ['sink priority', { faces: [front('false_front', 20, 10)], purpose: 'sink', microwave: true,
        rollouts: 2, blindSide: 'left' }, 'BSFF/BCL/Apron'],
      ['corner sink priority', { purpose: 'sink', corner: { kind: 45 }, microwave: true,
        rollouts: 2, blindSide: 'right' }, 'BSFF/45C/BCR/Apron'],
      ['right-angle sink priority', { purpose: 'sink', corner: 90, microwave: true }, 'BU/90C/Apron'],
      ['base corner', { faces: threeRows, corner: 90, rollouts: 1, blindSide: 'left' }, 'BU/90C/RO/BCL'],
      ['base microwave', { microwave: true, rollouts: 1, blindSide: 'right' }, 'BMD/RO/BCR'],
      ['upper microwave', { series: 'W', microwave: true, faces: threeRows, rollouts: 1 }, 'WM'],
      ['upper corner priority', { series: 'W', microwave: true, corner: 45, blindSide: 'left' }, 'W/45C/BCL'],
      ['tall interiors', { series: 'T', microwave: true, faces: threeRows, purpose: 'sink',
        corner: 90, rollouts: 1, blindSide: 'right' }, 'T/BCR'],
    ]) expect(alphaName({ series: 'B', ...input }), label).toBe(expected);
  });

  it('gathers ordered sizes, sink defaults, roll-outs and appliance shapes (AO3)', () => {
    const appliance = { ...newShape([], 'appliance'), kind: 'appliance', name: 'MiCrOwAvE' };
    const accessory = { ...newAccessory([], 'insert'), name: 'Section insert', shapeId: appliance.id };
    const insert = { accessories: [{ accessoryId: accessory.id }] };
    for (const { label, cell = {}, dimensions = {}, using = {}, expected, size } of [
      { label: 'default sink fixture', cell: { purpose: 'sink', face: { type: 'door', hinge: 'left' },
        interior: insert }, dimensions: { height: 28.5, depth: 19 }, expected: 'ESU/Apron' },
      { label: 'resolved roll-outs', cell: { face: { direction: 'vertical', children: [
        { type: 'drawer_front', size: 6 }, { type: 'pair_door' },
      ] }, interior: { rollouts: { count: 1 } } }, expected: 'BTD/RO' },
      { label: 'floor scribe crosses cutoff', dimensions: { z: 0, height: 25.75 },
        using: { scribe: 0.5 }, expected: 'BU', size: '24 x 26 1/4 x 24' },
      { label: 'cell box depth', cell: { depth: 22.25 }, expected: 'EU', size: '24 x 30 1/2 x 22 1/4' },
      { label: 'base appliance', cell: { interior: insert }, expected: 'BMD' },
      { label: 'upper appliance', cell: { interior: insert }, dimensions: { cabinetTypeId: 2 }, expected: 'WM' },
      { label: 'tall appliance', cell: { interior: insert }, dimensions: { cabinetTypeId: 3 }, expected: 'T' },
      { label: 'non-appliance shape', cell: { interior: insert },
        using: { shapes: [{ ...appliance, kind: 'accessory' }] }, expected: 'BU' },
      { label: 'named accessory without an appliance shape', cell: { interior: insert },
        using: { shapes: [], accessories: [{ ...accessory, name: 'Microwave', reportText: 'Microwave' }] }, expected: 'BU' },
    ]) {
      const settings = { ...DEFAULT_SETTINGS, runFlex: 0, shapes: [appliance], accessories: [accessory], ...using };
      const design = room({ walls: [wall({ runs: [run({
        width: 24, autoCount: false, ...dimensions,
        ends: { left: { type: 'none' }, right: { type: 'none' } },
        items: [{ ...auto('cabinet'), ...cell }],
      })] })] });
      const part = partNumbers(design, settings).parts.find(({ key }) => key === 'cabinet');
      expect(alphaNameFor(design, settings, part), label).toBe(expected);
      if (size) expect(shippingList(design, settings).rows.find(({ key }) => key === part.key).size, label).toBe(size);
    }
  });
});
