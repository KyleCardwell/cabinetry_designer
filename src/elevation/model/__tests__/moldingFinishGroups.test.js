import { expect, it } from 'vitest';
import { auto, room, run, wall } from '../../../test/builders.js';
import { shippingList } from '../../../reports/shippingList.js';
import { DEFAULT_SETTINGS } from '../constants.js';
import { DEFAULT_DOOR_STYLE } from '../doorStyles.js';
import { itemFinishGroup, newFinishGroup } from '../finishGroups.js';
import { itemFacts } from '../items/itemFacts.js';
import { roomPartList } from '../partList.js';
import { partNumbers, wallMoldingBadges } from '../partNumbers.js';
import { moldingPartKey, roomParts, runMoldingKey } from '../parts.js';
import { resolveWall, syncRoom } from '../room.js';
import { screenFace } from '../screenPaint.js';
import { connectWallStops } from './helpers/wallStops.js';

const groups = ['paint-grade', 'walnut', 'textured-melamine'].map((id, index) => ({
  ...newFinishGroup([], null, id), label: String.fromCharCode(65 + index),
  displayLabel: `Proj ${String.fromCharCode(65 + index)}`, materialId: `mat-${id}`,
  finish: id === 'walnut' ? 'Natural' : id === 'paint-grade' ? 'SW Alabaster' : 'Oak',
}));
const settings = { ...DEFAULT_SETTINGS, runFlex: 0,
  layerFinishGroups: [{ level: 'project', node: { finishGroups: groups } }] };
const plainKey = moldingPartKey('toeKick');
const walnutKey = moldingPartKey('toeKick', 'walnut');
// The twoWalls(117, 58) shipping anchor, built with the shared room/run/wall defaults.
const source = room({ wallOrder: ['first-wall', 'second-wall'], walls: [117, 58].map((width, index) =>
  wall({ id: index === 0 ? 'first-wall' : 'second-wall', x2: width, y1: index * 200, y2: index * 200,
    runs: [run({ id: index === 0 ? 'first' : 'second', width, autoCount: false,
      items: [auto(index === 0 ? 'a' : 'b')], anchors: { left: true, right: true },
      ends: { left: { type: 'none' }, right: { type: 'none' } },
    })] })) });
for (const host of [...source.walls]) connectWallStops(source, host);

it.each([
  { name: 'no groups', roomId: null, runIds: [null, null], keys: [plainKey], feet: [15] },
  { name: 'both runs on the room group', roomId: 'paint-grade', runIds: ['paint-grade', 'paint-grade'],
    keys: [plainKey], feet: [15] },
  { name: 'a second run group', roomId: 'paint-grade', runIds: [null, 'walnut'],
    keys: [plainKey, walnutKey], feet: [10, 5] },
  { name: 'run groups without a room group', roomId: null, runIds: ['walnut', 'walnut'],
    keys: [walnutKey], feet: [15] },
  { name: 'a picked molding kept separate', roomId: 'paint-grade', runIds: [null, 'walnut'],
    pick: 'walnut', keys: [plainKey, walnutKey], feet: [10, 5] },
])('numbers and measures $name per molding finish group (MT6)', ({ roomId, runIds, pick, keys, feet }) => {
  const document = structuredClone(source);
  document.finishGroupId = roomId;
  document.walls[0].runs[0].finishGroupId = runIds[0];
  document.walls[1].runs[0].finishGroupId = runIds[1];
  if (pick) document.reportParts = { [plainKey]: { finishGroupId: pick } };
  const resolved = syncRoom(document, settings);
  const parts = roomParts(resolved, settings).filter(({ kind }) => kind === 'molding');
  const rows = shippingList(resolved, settings).rows.filter(({ kind }) => kind === 'molding');
  expect(parts.map(({ key }) => key)).toEqual(keys);
  expect(rows.map(({ size }) => size.split('\n')[0])).toEqual(feet.map((n) => `${n} feet`));
  expect(rows.map(({ number }) => number)).toEqual(keys.map((_, index) => rows[0].number + index));
  for (const part of parts) {
    if (part.key === plainKey) expect(part).not.toHaveProperty('finishGroupId');
    else expect(part.finishGroupId).toBe('walnut');
  }
  if (pick) {
    expect(parts.map((part) => itemFinishGroup(resolved, settings, part).group.id)).toEqual(['walnut', 'walnut']);
    expect(itemFinishGroup(resolved, settings, parts[0]).source.level).toBe('part');
  }
});

it('orders molding footage and rips using each group and its first run doors (MT6)', () => {
  const document = structuredClone(source);
  document.finishGroupId = 'walnut';
  document.doorStyles = [
    { ...DEFAULT_DOOR_STYLE, id: 'slab', designId: 'slab-mdf' },
    { ...DEFAULT_DOOR_STYLE, id: 'five', designId: 'five-piece-square' },
  ];
  document.doorStyleId = 'slab';
  document.walls[1].runs[0].finishGroupId = 'textured-melamine';
  const resolved = syncRoom(document, settings);
  const key = moldingPartKey('toeKick', 'textured-melamine');
  const rows = shippingList(resolved, settings).rows.filter(({ kind }) => kind === 'molding');
  expect(rows).toMatchObject([
    { key: plainKey, size: '10 feet\nsend 1 extra length', notes: ['3 7/8" tall'] },
    { key, size: '5 feet\nsend 1 extra length', notes: ['from Alpha', '2 ea', '3 7/8" rips', '3 7/8" tall'] },
  ]);
  const factsFor = itemFacts(resolved, settings);
  const parts = roomParts(resolved, settings).filter(({ kind }) => kind === 'molding');
  expect(factsFor(parts[0]).run).toBeUndefined();
  expect(factsFor(parts[1])).toMatchObject({ wall: { id: 'second-wall' }, run: { id: 'second' } });
  // A run's five-piece pick changes its own molding's vendor, while the room molding uses room doors.
  document.walls[0].runs[0].doorStyleId = 'five';
  document.walls[1].runs[0].doorStyleId = 'five';
  const picked = shippingList(syncRoom(document, settings), settings).rows.filter(({ kind }) => kind === 'molding');
  expect(picked[0].notes).toEqual(['3 7/8" tall']);
  expect(picked[1].notes).toEqual(['3 7/8" tall']);
});

it('badges each wall and tags drawn toe kicks with their run molding key (MT6)', () => {
  const document = structuredClone(source);
  document.finishGroupId = 'paint-grade';
  document.walls[1].runs[0].finishGroupId = 'walnut';
  const resolved = syncRoom(document, settings);
  const numbers = partNumbers(resolved, settings);
  for (const [index, key] of [plainKey, walnutKey].entries()) {
    const view = resolveWall(resolved, resolved.walls[index]);
    expect(runMoldingKey(resolved, settings, 'toeKick', view.runs[0])).toBe(key);
    expect(wallMoldingBadges(resolved, view, settings, numbers.byKey)).toMatchObject([
      { key, number: numbers.byKey.get(key) },
    ]);
    const screen = screenFace(resolved, resolved.walls[index], 'front', settings);
    expect(screen.parts.filter(({ kind }) => kind === 'toe_kick').map(({ itemKey }) => itemKey)).toEqual([key]);
  }
  const list = roomPartList(resolved, settings);
  const pieces = [...list.plan.parts, ...list.elevations.flatMap(({ parts }) => parts)]
    .filter(({ kind }) => kind === 'toe_kick');
  expect(pieces.length).toBeGreaterThanOrEqual(2);
  for (const piece of pieces) expect(piece.itemKey).toBe(piece.runId === 'first' ? plainKey : walnutKey);
});
