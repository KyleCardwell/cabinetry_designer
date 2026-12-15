import { expect, it } from 'vitest';
import { auto, room, run, wall } from '../../test/builders.js';
import { DEFAULT_SETTINGS } from '../../elevation/model/constants.js';
import { DEFAULT_DOOR_STYLE, DOOR_DESIGNS } from '../../elevation/model/doorStyles.js';
import { newFinishGroup } from '../../elevation/model/finishGroups.js';
import { doorLines } from '../../elevation/model/items/doorLines.js';
import { syncRoom } from '../../elevation/model/room.js';
import { alphaOrder } from '../alphaOrder.js';
import { doorOrder } from '../doorOrder.js';
import { reportHeader } from '../header.js';

const styles = DOOR_DESIGNS.map((design) => ({ ...DEFAULT_DOOR_STYLE, id: design.id,
  designId: design.id, thickness: design.defaults.thickness }));
const settings = { ...DEFAULT_SETTINGS, layerFinishGroups: [{ level: 'project', node: { finishGroups: [
  { ...newFinishGroup([], null, 'walnut'), materialId: 'mat-walnut', wireBrushed: true },
  { ...newFinishGroup([], null, 'paint'), materialId: 'mat-paint-grade' },
] } }] };
const drawers = { direction: 'vertical', children: [
  { type: 'drawer_front', size: 5.875 }, { type: 'drawer_front', size: 12 }, { type: 'drawer_front', size: 12 },
] };

it.each([
  ['five-piece-square', undefined, 'stillwater', 'STILLWATER', '3" Stiles & Rails - Shop note', false],
  ['five-piece-square', 'walnut', 'stillwater', 'STILLWATER', 'UNASSEMBLED - 3" Stiles & Rails - Shop note', true],
  ['slab-mdf', 'walnut', 'alpha', 'ALPHA', 'Shop note', false],
  ['slab-mdf', undefined, null, null, 'Shop note', false],
])('routes %s drawer fronts with group %s to vendor and assembly pages (MT5)',
  (doorStyleId, finishGroupId, vendorId, vendor, notes, unassembled) => {
    const effective = { ...settings, report: { ...settings.report, doorFormNote: 'Shop note' } };
    const design = syncRoom(room({ doorStyles: styles, doorStyleId, finishGroupId,
      walls: [wall({ runs: [run({ width: 24, autoCount: false,
        ends: { left: { type: 'none' }, right: { type: 'none' } },
        items: [{ ...auto('cab'), face: drawers }],
      })] })] }), effective);
    const { pages } = doorOrder(design, effective);
    expect(pages).toHaveLength(1);
    expect(pages[0]).toMatchObject({ vendorId, type: 'drawer_fronts', header: { vendor, notes },
      sections: [{ title: 'Drawer Fronts' }] });
    const items = doorLines(design, effective).items;
    expect(items).toHaveLength(3);
    for (const item of items) {
      expect(item.vendor?.id ?? null).toBe(vendorId);
      expect(item.unassembled).toBe(unassembled);
    }
  });

it.each([
  [{ vendorId: 'shop' }, true, false],
  [{ frontVendorId: 'shop' }, false, true],
  [{ vendorId: 'stillwater' }, true, false],
])('orders box and fronts independently for pick %j (MT5)', (pick, frontsListed, boxListed) => {
  const design = syncRoom(room({ boxMaterial: { materialId: 'mat-white-melamine' },
    walls: [wall({ runs: [run({ autoCount: false, items: [
      { ...auto('cab'), face: drawers, boxMaterial: { materialId: 'mat-walnut' } },
    ] })] })], reportParts: { cab: pick },
  }), settings);
  expect(doorLines(design, settings).items.some(({ key }) => key === 'cab')).toBe(frontsListed);
  const order = alphaOrder(design, settings, reportHeader({ room: design, settings }));
  expect(order.lines).toHaveLength(boxListed ? 1 : 0);
  expect(order.setups.map(({ box }) => box.face)).toEqual(boxListed
    ? ['WHITE MELAMINE', 'WALNUT'] : ['WHITE MELAMINE']);
});

it.each(['five-piece-square', 'slab-mdf'])('splits %s pages by vendor with no vendor last (MT5)', (doorStyleId) => {
  const design = syncRoom(room({ doorStyles: styles, doorStyleId, walls: [wall({ runs: [run({ autoCount: false, items: [
    { ...auto('cab'), face: drawers }, { ...auto('other'), face: drawers },
    ...(doorStyleId === 'slab-mdf' ? [{ ...auto('unassigned'), face: drawers }] : []),
  ] })] })], reportParts: { cab: { frontVendorId: 'stillwater' }, other: { frontVendorId: 'alpha' } } }), settings);
  for (const vendors of [settings.vendors, [...settings.vendors].reverse()]) {
    const { pages } = doorOrder(design, { ...settings, vendors });
    const expected = vendors.filter(({ id }) => ['alpha', 'stillwater'].includes(id));
    expect(pages.map(({ header }) => header.vendor)).toEqual([
      ...expected.map(({ name }) => name.toUpperCase()), ...(doorStyleId === 'slab-mdf' ? [null] : []),
    ]);
    expect(pages.map(({ vendorId }) => vendorId)).toEqual([
      ...expected.map(({ id }) => id), ...(doorStyleId === 'slab-mdf' ? [null] : []),
    ]);
    expect(new Set(pages.map(({ styleId }) => styleId)).size).toBe(1);
  }
});

it('omits an MDF panel with nosing from the door order (MT5)', () => {
  const design = syncRoom(room({ doorStyles: styles, doorStyleId: 'slab-mdf', finishGroupId: 'paint',
    walls: [wall({ runs: [run({ autoCount: false, items: [
      { ...auto('cab'), face: drawers },
      { id: 'side', kind: 'panel', width: 1.5625, styleId: 'slab-mdf' },
    ] })] })],
  }), settings);
  expect(doorLines(design, settings).items.map(({ key }) => key)).toEqual(['cab', 'cab', 'cab']);
  expect(doorOrder(design, settings).pages.flatMap(({ sections }) => sections.flatMap(({ lines }) => lines)))
    .toHaveLength(2);
});

it('puts assembled short slab fronts before wire-brushed five-piece fronts and panels (MT5)', () => {
  const design = syncRoom(room({ finishGroupId: 'walnut', walls: [wall({ runs: [run({
    autoCount: false, ends: { left: { type: 'none' }, right: { type: 'end_panel' } },
    items: [{ ...auto('cab'), face: { ...drawers, children: [
      { type: 'drawer_front', size: 4.5 }, ...drawers.children.slice(1),
    ] } }],
  })] })] }), settings);
  const { pages } = doorOrder(design, settings);
  expect(pages.map(({ type, header }) => [type, header.notes])).toEqual([
    ['slab', settings.report.doorFormNote || null],
    ['drawer_fronts', ['UNASSEMBLED', '3" Stiles & Rails', settings.report.doorFormNote].filter(Boolean).join(' - ')],
    ['doors', ['UNASSEMBLED', '3" Stiles & Rails', settings.report.doorFormNote].filter(Boolean).join(' - ')],
  ]);
  expect(doorLines(design, settings).items.find(({ kind }) => kind === 'endPanel'))
    .toMatchObject({ vendor: { id: 'stillwater' }, unassembled: true });
});
