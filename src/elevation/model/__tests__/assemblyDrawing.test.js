import { expect, it } from 'vitest';
import { auto, room, run, wall } from '../../../test/builders.js';
import { shippingList } from '../../../reports/shippingList.js';
import { createAssemblyRun } from '../assemblies.js';
import { DEFAULT_SETTINGS } from '../constants.js';
import { elevationParts } from '../elevationParts.js';
import { gridLeaves } from '../grid.js';
import { planRunPieces } from '../planPieces.js';
import { planSolidParts } from '../planParts.js';
import { resolveWall, syncRoom } from '../room.js';
import { joinTouchingEdges } from '../runJoins.js';
import { runScene } from '../runScene.js';
import { pickedMoldings } from './helpers/pickedMoldings.js';

it.each([
  ['draws hood regions as elevation panels', 'elevation'],
  ['uses each region depth', 'depth'],
  ['draws hood footprints at region tops', 'plan'],
])('%s (AS2)', (_, mode) => {
  const face = wall({ x2: 240 });
  const drawing = room({ walls: [face] });
  const hood = createAssemblyRun({ preset: 'hood', centerX: 120 },
    { settings: DEFAULT_SETTINGS, room: drawing, wall: face });
  if (mode === 'depth') gridLeaves(hood.grid).find(({ kind }) => kind === 'canopy').depth = 13;
  face.runs = [hood];
  const synced = syncRoom(drawing, DEFAULT_SETTINGS);
  const view = resolveWall(synced, synced.walls[0]);
  const resolved = view.runs[0];
  if (mode === 'plan') {
    const scene = runScene(synced, view, resolved, DEFAULT_SETTINGS);
    const plan = planRunPieces(synced, view, resolved, DEFAULT_SETTINGS, scene.result, scene.faceLayouts);
    expect(plan.boxes).toEqual([]);
    expect(plan.returns).toEqual([]);
    const apron = gridLeaves(resolved.grid).find(({ kind }) => kind === 'apron');
    const canopy = gridLeaves(resolved.grid).find(({ kind }) => kind === 'canopy');
    expect(plan.faces).toEqual([
      { key: apron.id, kind: 'panel', start: 96, end: 144, back: 0, front: 22, top: 78 },
      { key: canopy.id, kind: 'panel', start: 96, end: 144, back: 0, front: 12.875, top: 90 },
      { key: `${canopy.id}:slope`, kind: 'panel', start: 96, end: 144, back: 12.875, front: 22, top: 90 },
    ]);
    expect(planSolidParts(synced, DEFAULT_SETTINGS).filter(({ runId }) => runId === hood.id)
      .map(({ kind, top }) => ({ kind, top }))).toEqual([
      { kind: 'panel', top: 78 }, { kind: 'panel', top: 90 }, { kind: 'panel', top: 90 },
    ]);
  } else {
    const parts = elevationParts(synced, synced.walls[0], 'front', DEFAULT_SETTINGS);
    expect(parts.map(({ kind, x, z, width, height, back, front }) =>
      ({ kind, x, z, width, height, back, front }))).toEqual([
      { kind: 'panel', x: 96, z: 72, width: 48, height: 6, back: 0, front: 22 },
      { kind: 'panel', x: 96, z: 78, width: 48, height: 12, back: 0, front: mode === 'depth' ? 13 : 22 },
    ]);
  }
});

it('ships joined uppers and crown without hood region lines (AS1)', () => {
  const settings = pickedMoldings(DEFAULT_SETTINGS);
  const face = wall({ x2: 240, runs: [
    run({ id: 'left', cabinetTypeId: 2, x: 66, width: 30, z: 54, height: 36, depth: 12,
      top: 'crown', autoCount: false, items: [{ ...auto('left-cab'), box: { finLeft: true, finRight: true } }],
      ends: { left: { type: 'none' }, right: { type: 'none' } } }),
    run({ id: 'right', cabinetTypeId: 2, x: 144, width: 30, z: 54, height: 36, depth: 12,
      top: 'crown', autoCount: false, items: [{ ...auto('right-cab'), box: { finLeft: true, finRight: true } }],
      ends: { left: { type: 'none' }, right: { type: 'none' } } }),
  ] });
  const drawing = room({ walls: [face], profile: { topMoldProfileId: 'none' } });
  const before = shippingList(syncRoom(drawing, settings), settings).rows;
  const hood = createAssemblyRun({ preset: 'hood', centerX: 120 }, { settings, room: drawing, wall: face });
  face.runs.push(hood);
  const joined = joinTouchingEdges(drawing, face.id, hood.id, settings);
  expect(joined.ok).toBe(true);
  expect(joined.joined).toHaveLength(2);
  // This crown-only room uses manual open ends at the joins.
  for (const member of joined.room.walls[0].runs) {
    member.ends = { left: { type: 'none' }, right: { type: 'none' } };
  }
  const after = shippingList(syncRoom(joined.room, settings), settings).rows;
  expect(after.filter(({ key }) => key !== 'molding:crown')).toEqual(before.filter(({ key }) => key !== 'molding:crown'));
  const crown = (rows) => rows.find(({ key }) => key === 'molding:crown');
  expect(crown(after)).toBeDefined();
  expect(crown(after).size).not.toBe(crown(before).size);
});
