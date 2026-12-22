import { expect, it } from 'vitest';
import { room, wall } from '../../../test/builders.js';
import { createAssemblyRun } from '../assemblies.js';
import { assemblySideChains, assemblySideDrawing } from '../assemblySideView.js';
import { DEFAULT_SETTINGS } from '../constants.js';
import { resolveWall, syncRoom } from '../room.js';
import { runScene } from '../runScene.js';

it('measures hood bottom and top depths and each region height (AS2)', () => {
  const face = wall({ x2: 240 });
  const drawing = room({ walls: [face] });
  const hood = createAssemblyRun({ preset: 'hood', centerX: 120 },
    { settings: DEFAULT_SETTINGS, room: drawing, wall: face });
  face.runs = [hood];
  const synced = syncRoom(drawing, DEFAULT_SETTINGS);
  const view = resolveWall(synced, synced.walls[0]);
  const run = view.runs[0];
  const side = assemblySideDrawing(synced, view, run, DEFAULT_SETTINGS);
  const { regions } = runScene(synced, view, run, DEFAULT_SETTINGS);
  expect(assemblySideChains(run, regions, side)).toEqual({
    below: [[{ kind: 'depth', start: 0, end: 22 }]],
    above: [[{ kind: 'depth', start: 0, end: 12.875 }]],
    heights: { side: 'right', columns: {
      inner: [{ kind: 'piece', start: 72, end: 78 }, { kind: 'piece', start: 78, end: 90 }],
      middle: [{ kind: 'run', start: 72, end: 90 }],
      outer: [],
    } },
  });
});
