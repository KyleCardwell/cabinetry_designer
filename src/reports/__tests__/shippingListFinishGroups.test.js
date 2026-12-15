import { expect, it } from 'vitest';
import { auto, room, run, wall } from '../../test/builders.js';
import { DEFAULT_SETTINGS } from '../../elevation/model/constants.js';
import { newFinishGroup } from '../../elevation/model/finishGroups.js';
import { syncRoom } from '../../elevation/model/room.js';
import { shippingList } from '../shippingList.js';

const P = { ...newFinishGroup([], null, 'P'), materialId: 'mat-paint-grade', finish: 'SW Alabaster' };
const W = { ...newFinishGroup([P], null, 'W'), materialId: 'mat-walnut', finish: 'Natural' };
const settings = { ...DEFAULT_SETTINGS, runFlex: 0,
  layerFinishGroups: [{ level: 'project', node: { finishGroups: [P, W] } }] };

it.each([
  { name: 'one group', own: P.id, ids: [P.id] },
  { name: 'two run groups with toe kicks', own: P.id, runPick: W.id, ids: [P.id, W.id] },
  { name: 'a cabinet-picked ROT', own: P.id, cabinetPick: W.id, ids: [P.id, W.id] },
  { name: 'parts without a room group', own: null, runPick: W.id, ids: [null, W.id] },
])('sections $name without changing part numbers (MT6)', ({ own, runPick, cabinetPick, ids }) => {
  const document = syncRoom(room({ finishGroupId: own, partNumberOverrides: { a: 20, b: 7 },
    walls: [wall({ runs: [undefined, runPick].map((finishGroupId, index) => run({
      id: `run-${index}`, x: index * 72, width: 60, autoCount: false, top: 'none', finishGroupId,
      ends: { left: { type: 'none' }, right: { type: 'none' } },
      items: [{ ...auto(index ? 'b' : 'a'), ...(index && cabinetPick ? {
        finishGroupId: cabinetPick, purpose: 'trash', face: { type: 'door', size: null, action: 'pullout' },
      } : {}) }],
    })) })],
  }), settings);
  const list = shippingList(document, settings);
  const numbered = list.rows.filter(({ number }) => number != null);
  expect(numbered.map(({ number }) => number)).toEqual(numbered.map(({ number }) => number).sort((a, b) => a - b));
  expect(numbered.find(({ key }) => key === 'a').number).toBe(20);
  expect(numbered.find(({ key }) => key === 'b').number).toBe(7);
  if (ids.length === 1) {
    expect(list).not.toHaveProperty('sections');
    return;
  }
  expect(list.sections.map(({ groupId }) => groupId)).toEqual(ids);
  expect(list.sections.map(({ wood, finish }) => ({ wood, finish }))).toEqual([
    { wood: own ? 'PAINT GRADE' : '', finish: own ? 'SW ALABASTER' : '' },
    { wood: 'WALNUT', finish: 'NATURAL' },
  ]);
  const sectionKeys = list.sections.flatMap(({ rowKeys }) => rowKeys);
  expect(sectionKeys).toHaveLength(list.rows.length);
  expect(new Set(sectionKeys)).toEqual(new Set(list.rows.map(({ key }) => key)));
  expect(list.sections[0].rowKeys.at(-1)).toBe('adjustable-shelves');
  for (const section of list.sections) {
    const keys = new Set(section.rowKeys);
    expect(section.rowKeys.filter((key) => key !== 'adjustable-shelves'))
      .toEqual(numbered.filter(({ key }) => keys.has(key)).map(({ key }) => key));
  }
  expect(list.sections[0].rowKeys).toContain('a');
  expect(list.sections[1].rowKeys).toContain('b');
  if (cabinetPick) {
    expect(list.sections[1].rowKeys).toEqual(expect.arrayContaining(['b:rot:r', 'b:lid:r']));
    expect(list.sections[0].rowKeys).toContain('molding:toeKick');
  } else {
    expect(list.sections[0].rowKeys).toContain('molding:toeKick');
    expect(list.sections[1].rowKeys).toContain('molding:toeKick:W');
  }
});
