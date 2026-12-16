import { expect, it } from 'vitest';
import { auto, fixed, room, run, wall } from '../../../../test/builders.js';
import { shippingList } from '../../../../reports/shippingList.js';
import { DEFAULT_SETTINGS } from '../../constants.js';
import { DEFAULT_DOOR_STYLE, DOOR_DESIGNS } from '../../doorStyles.js';
import { newFinishGroup } from '../../finishGroups.js';
import { itemReport } from '../itemReport.js';

it.each([
  [{}, '24 x 18'],
  [{ rectangle: () => ({ back: 0, front: 12.5 }) }, '24 x 18 x 12 1/2'],
])('reports an unknown kind with its available dimensions: %s (GC3.4)', (facts, size) => {
  const item = { key: 'x', kind: 'bench_seat', width: 24, height: 18 };
  const ctx = { room: {}, settings: DEFAULT_SETTINGS, doorNotes: () => undefined };
  expect(itemReport(item, facts, ctx)).toEqual({ description: 'Bench Seat', size, notes: [] });
});

const settings = { ...DEFAULT_SETTINGS, runFlex: 0, layerFinishGroups: [{ level: 'project', node: {
  finishGroups: [{ ...newFinishGroup([], null, 'walnut'), materialId: 'mat-walnut', grain: 'vertical' }],
} }] };
const styles = DOOR_DESIGNS.map((design) => ({ ...DEFAULT_DOOR_STYLE, id: design.id,
  designId: design.id, thickness: design.defaults.thickness }));
const ends = { left: { type: 'none' }, right: { type: 'none' } };
const filler = run({ autoCount: false, items: [auto('cab')],
  ends: { ...ends, left: { type: 'filler', width: 3 } } });
const shelf = run({ x: 12, width: 66, depth: 12, autoCount: false, ends,
  items: [fixed('cab', 30), { ...fixed('s', 36), kind: 'shelves', shelves: { count: 1 } }] });

it.each([
  { behavior: 'lists an L filler blank before banding and shape', input: filler, key: 'run-1:left',
    size: '3 x 30 1/2 x 3 1/8',
    notes: ['from Alpha', '7" wide blank to cut & fold', 'band 2w, 1h', 'L-shape'] },
  { behavior: 'lists flat end panel banding without door-order notes', key: 'run-1:right',
    input: run({ autoCount: false, items: [auto('cab')], ends: { ...ends, right: { type: 'end_panel' } } }),
    size: '25 3/8 x 30 1/2 x 3/4', notes: ['from Alpha', 'band 2w, 1h'] },
  { behavior: 'lists a wrapped shelf blank and its free right edge', input: shelf, key: 's:shelf-1',
    size: '36 x 12 x 1 1/2', notes: ['from Alpha', '26" deep blank to cut & fold', 'band 1w, 1h (right)'] },
  { behavior: 'lists an L shelf blank and fold after banding', input: shelf, key: 's:shelf-1',
    pick: { shelfFold: 'l' }, size: '36 x 12 x 1 1/2',
    notes: ['from Alpha', '14" deep blank to cut & fold', 'band 1w, 1h (right)', 'L-shape'] },
  { behavior: 'replaces rule banding with typed text', input: filler, key: 'run-1:left',
    pick: { banding: 'no banding' }, size: '3 x 30 1/2 x 3 1/8',
    notes: ['from Alpha', '7" wide blank to cut & fold', 'no banding', 'L-shape'] },
  { behavior: 'omits cabinet-order instructions on a shop-built filler', input: filler, key: 'run-1:left',
    pick: { vendorId: 'shop' }, size: '3 x 30 1/2 x 3 1/8', notes: ['L-shape'] },
])('$behavior (AO6)', ({ input, key, pick = {}, size, notes }) => {
  const document = room({ doorStyles: styles, doorStyleId: 'slab-mdf', finishGroupId: 'walnut',
    walls: [wall({ runs: [input] })], reportParts: { [key]: pick } });
  expect(shippingList(document, settings).rows.find((row) => row.key === key)).toMatchObject({ size, notes });
});
