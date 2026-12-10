import { expect, it } from 'vitest';
import { starterFixtureShapes, isShape, isShapeList, fitShapeBox, shapeOutlines } from '../index.js';
import { arcExtremes, outlineBounds } from '../sectionProfileOutline.js';
import { handFixtureShapes } from './handFixtureShapes.js';

it.each([
  {
    behavior: 'creates four valid fixtures with tight boxes and a forward toilet bowl',
    check(shapes) {
      shapes = [...handFixtureShapes(), shapes.find(({ name }) => name === 'Toilet')];
      expect(shapes.map(({ name }) => name)).toEqual([
        'Kitchen faucet', 'Bath faucet', 'Wall-mount bath faucet', 'Toilet',
      ]);
      expect(shapes.every(isShape)).toBe(true);
      expect(isShapeList(shapes)).toBe(true);
      const boxes = [
        { x: -1.25, y: -8.625, z: 0, w: 2.5, d: 9.875, h: 15 },
        { x: -1, y: -5, z: 0, w: 2, d: 6, h: 7 },
        { x: -1.5, y: -8, z: -1.5, w: 3, d: 8, h: 3 },
        { x: -10, y: -28, z: 0, w: 20, d: 28, h: 30 },
      ];
      shapes.forEach((shape, index) => {
        expect(shape).toMatchObject({ version: 1, archived: false, kind: 'fixture', stretch: {} });
        expect(shape).not.toHaveProperty('builder');
        expect(shape).not.toHaveProperty('notes');
        expect(shape.box).toEqual(boxes[index]);
        expect(fitShapeBox(shape).box).toEqual(boxes[index]);
      });
      const outlines = shapeOutlines(shapes[3].views.plan);
      const bounds = outlines.map(({ outline }) => outlineBounds(outline));
      expect({
        minX: Math.min(...bounds.map(({ minX }) => minX)),
        maxX: Math.max(...bounds.map(({ maxX }) => maxX)),
        minY: Math.min(...bounds.map(({ minY }) => minY)),
        maxY: Math.max(...bounds.map(({ maxY }) => maxY)),
      }).toEqual({ minX: -10, maxX: 10, minY: -28, maxY: 0 });
      const tip = arcExtremes(outlines[1].outline).find(([, y]) => y === -28);
      expect(tip).toBeDefined();
      expect(tip[0]).toBeCloseTo(0, 10);
      expect(tip[1]).toBe(-28);
    },
  },
  {
    behavior: 'creates fresh fixture shapes with distinct UUIDs on every call',
    check(shapes) {
      const next = starterFixtureShapes();
      const ids = new Set(shapes.map(({ id }) => id));
      expect(next.every(({ id }) => !ids.has(id))).toBe(true);
      expect(new Set([...shapes, ...next].map(({ id }) => id)).size).toBe(8);
      for (const shape of [...shapes, ...next]) {
        expect(shape.id).toMatch(/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i);
      }
      next.forEach((shape, index) => {
        expect(shape).not.toBe(shapes[index]);
        expect(shape.views.front.points).not.toBe(shapes[index].views.front.points);
      });
    },
  },
])('$behavior (PL1)', ({ check }) => check(starterFixtureShapes()));

it.each([{
  names: ['Kitchen faucet', 'Bath faucet', 'Wall-mount bath faucet', 'Toilet'],
  box: { x: -5.25, y: -9.65, z: 0, w: 10.5, d: 10.9, h: 16.632 },
  views: ['back', 'left'],
}])('creates valid shop fixtures in order with the kitchen box and back and left views (PL7)', ({ names, box, views }) => {
  const shapes = starterFixtureShapes();
  expect(shapes.map(({ name }) => name)).toEqual(names);
  expect(shapes.every(isShape)).toBe(true);
  for (const shape of shapes) {
    expect(shape).toMatchObject({ kind: 'fixture', version: 1, archived: false, stretch: {} });
  }
  const [kitchen] = shapes;
  for (const [axis, expected] of Object.entries(box)) {
    expect(Math.abs(kitchen.box[axis] - expected)).toBeLessThanOrEqual(0.01);
  }
  for (const view of views) expect(kitchen.views[view]).toBeDefined();
});
