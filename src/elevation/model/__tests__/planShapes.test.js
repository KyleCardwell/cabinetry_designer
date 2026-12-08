import { expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../constants.js';
import { toDrawingPayload } from '../drawingPayload.js';
import { elevationToPlan } from '../geometry.js';
import { planShapes } from '../planParts.js';
import { resolveWall, syncRoom } from '../room.js';
import { runSinks } from '../sinks.js';
import { wallSideFrame } from '../wallSides.js';
import { auto, room, run, wall } from '../../../test/builders.js';

it('maps placed sink loops into fixture plan shapes and the drawing payload (PL2)', () => {
  const settings = { ...DEFAULT_SETTINGS };
  const sink = { id: 'sink', shape: 'rectangle', width: 20, depth: 16, radius: 2,
    mount: 'undermount', setback: 3, from: 'C', to: 'C' };
  const design = syncRoom(room({ walls: [wall({ x1: 0, y1: 0, x2: 120, y2: 0, runs: [run({
    width: 60, autoCount: false, top: 'wood', sinks: [sink],
    items: [{ ...auto('C'), face: { type: 'door', size: null } }],
  })] })] }), settings);
  const stored = design.walls[0];
  const view = resolveWall(design, stored);
  const frame = wallSideFrame(design, stored, 'front');
  const [placed] = runSinks(design, view, view.runs[0], settings);
  const expected = [{ id: sink.id, kind: 'fixture', top: 36,
    loops: placed.plan.loops.map(({ closed, points }) => ({ closed,
      points: points.map(([u, v, bulge]) => {
        const point = elevationToPlan(frame, u, v);
        return [point.x + 0, 0 - point.y, -bulge || 0];
      }),
    })),
  }];
  expect(expected[0].loops).toHaveLength(1);
  expect(planShapes(design, settings)).toEqual(expected);
  expect(toDrawingPayload(design, settings).plan.shapes).toEqual(expected);
});
