import { expect, it } from 'vitest';
import { room, wall } from '../../../test/builders.js';
import { createAssemblyRun } from '../assemblies.js';
import { DEFAULT_SETTINGS } from '../constants.js';
import { gridLeaves } from '../grid.js';
import { pickStack } from '../pick.js';
import { resolveWall, syncRoom } from '../room.js';

it('picks the mirrored canopy and hood from the back (AS3.2)', () => {
  const face = wall({ x2: 240, thickness: 0, thicknessOverride: 0 });
  const drawing = room({ walls: [face] });
  const hood = createAssemblyRun({ preset: 'hood', centerX: 84 },
    { settings: DEFAULT_SETTINGS, room: drawing, wall: face });
  face.runs.push(hood);
  const synced = syncRoom(drawing, DEFAULT_SETTINGS);
  const back = resolveWall(synced, synced.walls[0], 'back');
  const canopy = gridLeaves(hood.grid).find(({ kind }) => kind === 'canopy');
  const stack = pickStack(synced, back, DEFAULT_SETTINGS, { x: 150, z: 85 });
  expect(stack.map(({ kind, selection }) => ({ kind, selection }))).toEqual([
    { kind: 'piece', selection: { runId: hood.id, pieceId: canopy.id } },
    { kind: 'run', selection: { runId: hood.id } },
    { kind: 'wall', selection: null },
  ]);
  expect(stack.slice(0, 2).map(({ label }) => label)).toEqual(['Canopy 48" × 12"', 'Upper run 48"']);
  expect(pickStack(synced, back, DEFAULT_SETTINGS, { x: 80, z: 85 })
    .some(({ selection }) => selection?.runId === hood.id)).toBe(false);
});
