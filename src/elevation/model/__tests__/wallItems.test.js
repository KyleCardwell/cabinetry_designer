import { expect, it } from 'vitest';
import { DEFAULT_SETTINGS, wallItems } from '../index.js';
import { faceDrawing, toDrawingPayload } from '../drawingPayload.js';
import { starterFixtureShapes } from '../fixtureShapes.js';
import { syncRoom } from '../room.js';
import { outlineBounds } from '../sectionProfileOutline.js';
import { room, wall } from '../../../test/builders.js';

it.each([{ cases: [
  { patch: {}, bounds: { x: 20, z: 0, width: 20, height: 30 } },
  { patch: { from: 'right', x: 18 }, bounds: { x: 92, z: 0, width: 20, height: 30 } },
  { patch: { zFrom: 'ceiling', z: 60 }, bounds: { x: 20, z: 36, width: 20, height: 30 } },
  { patch: { wallSide: 'back' }, bounds: { x: 20, z: 0, width: 20, height: 30 } },
  { patch: { shapeId: 'gone' } },
] }])('places wall items from either end and height reference on their own face (PL5)', ({ cases }) => {
  const shape = starterFixtureShapes().find(({ name }) => name === 'Toilet');
  const settings = { ...DEFAULT_SETTINGS, shapes: [shape] };
  for (const { patch, bounds } of cases) {
    const item = { id: 't1', shapeId: shape.id, from: 'left', x: 30, z: 0, gap: 0.5, ...patch };
    const stored = wall({ x1: 0, y1: 0, x2: 120, y2: 0, height: 96, items: [item] });
    const design = room({ walls: [stored] });
    const side = item.wallSide ?? 'front';
    const placed = wallItems(design, stored, side, settings);
    if (!bounds) {
      expect(placed).toHaveLength(0);
      expect(placed.warnings).toEqual([{
        code: 'wall-item-shape-missing', itemId: 't1',
        message: "A wall item's shape is missing from the library.",
      }]);
      continue;
    }
    expect(placed.warnings).toEqual([]);
    expect(placed).toHaveLength(1);
    expect(placed[0].item).toBe(item);
    expect(placed[0]).toMatchObject({ shapeName: 'Toilet', kind: 'fixture',
      elevation: { bounds, front: 28.5, back: 0.5 }, plan: { top: bounds.z + 30 } });
    const [tank, bowl] = placed[0].plan.loops;
    const u = bounds.x + 10;
    expect(tank).toEqual({ closed: true, points: [
      [u - 10, 8.5, 0], [u + 10, 8.5, 0], [u + 10, 0.5, 0], [u - 10, 0.5, 0],
    ] });
    expect(bowl.closed).toBe(true);
    expect(bowl.points).toEqual([[u - 7, 8.5, 0], [u + 7, 8.5, 0],
      [u + 7, 21.5, 1], [u - 7, 21.5, 0]]);
    // A positive semicircle from right to left has its centre at the endpoints' midpoint.
    expect([(bowl.points[2][0] + bowl.points[3][0]) / 2,
      (bowl.points[2][1] + bowl.points[3][1]) / 2]).toEqual([u, 21.5]);
    expect((bowl.points[2][0] - bowl.points[3][0]) / 2).toBe(7);
    expect(outlineBounds(bowl.points).maxY).toBeCloseTo(28.5, 8);
    expect(faceDrawing(design, stored, side, settings).parts.find(({ id }) => id === 't1'))
      .toMatchObject({ kind: 'fixture', ...bounds });
    expect(faceDrawing(design, stored, side === 'front' ? 'back' : 'front', settings)
      .parts.some(({ id }) => id === 't1')).toBe(false);
    if (side === 'back') {
      const payload = toDrawingPayload(syncRoom(design, settings), settings);
      expect(payload.elevations.map(({ side }) => side)).toEqual(['back']);
      expect(payload.elevations[0].parts.find(({ id }) => id === 't1')).toMatchObject(bounds);
      expect(payload.plan.shapes.find(({ id }) => id === 't1').loops[0].points)
        .toEqual([[100, stored.thickness + 8.5, 0], [80, stored.thickness + 8.5, 0],
          [80, stored.thickness + 0.5, 0], [100, stored.thickness + 0.5, 0]]);
    }
  }
});

it('includes wall fixtures and their shapes in drawing payloads without part numbers (PL5)', () => {
  const shape = starterFixtureShapes().find(({ name }) => name === 'Toilet');
  const settings = { ...DEFAULT_SETTINGS, shapes: [shape] };
  const design = syncRoom(room({ walls: [wall({
    x1: 0, y1: 0, x2: 120, y2: 0, height: 96,
    items: [{ id: 't1', shapeId: shape.id, from: 'left', x: 30, z: 0, gap: 0.5 }],
  })] }), settings);
  const payload = toDrawingPayload(design, settings);
  expect(payload.elevations).toHaveLength(1);
  const elevation = payload.elevations[0];
  expect(elevation.side).toBe('front');
  expect(elevation.parts.find(({ id }) => id === 't1')).toEqual({
    id: 't1', kind: 'fixture', x: 20, z: 0, width: 20, height: 30, front: 28.5, back: 0.5,
    coversBoxEdges: false, opaque: false, openEdges: ['left', 'right', 'top', 'bottom'],
  });
  const [placed] = wallItems(design, design.walls[0], 'front', settings);
  expect(elevation.shapes).toEqual([{
    partId: 't1', kind: 'fixture', depth: 0,
    loops: placed.elevation.outlines.map(({ closed, outline }) => ({ closed, points: outline })),
  }]);
  expect(payload.plan.shapes).toEqual([{
    id: 't1', kind: 'fixture', top: 30,
    loops: placed.plan.loops.map(({ closed, points }) => ({ closed,
      points: points.map(([u, v, bulge]) => [u, -v, -bulge || 0]),
    })),
  }]);
  expect(elevation.partNumbers).toEqual([]);
});
