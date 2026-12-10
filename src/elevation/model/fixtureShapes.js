import { v4 as uuid } from 'uuid';
import { fixtures } from './starterFixtures.json';

function rectangle(left, bottom, right, top) {
  return { points: [[left, bottom], [right, bottom], [right, top], [left, top]] };
}

/** Closed paths, with optional arcs keyed by their starting point's index. */
function view(...paths) {
  const points = {};
  const loops = paths.map((path, loopIndex) => {
    const ids = path.points.map((point, index) => {
      const id = `l${loopIndex}p${index}`;
      points[id] = point;
      return id;
    });
    return {
      id: `l${loopIndex}`, closed: true,
      segs: ids.map((from, index) => ({
        type: path.arcs?.[index] ? 'arc' : 'line',
        from, to: ids[(index + 1) % ids.length],
        ...path.arcs?.[index],
      })),
    };
  });
  return { units: 'in', points, loops };
}

function fixture(name, box, views) {
  return { id: uuid(), name, version: 1, archived: false, kind: 'fixture', box, views, stretch: {} };
}

/** Editable team-library starters; y points back toward the wall in every view. */
export function starterFixtureShapes() {
  const shapes = structuredClone(fixtures).map(({ name, box, views }) => fixture(name, box, views));
  if (!shapes.some(({ name }) => name === 'Toilet')) {
    shapes.push(fixture('Toilet', { x: -10, y: -28, z: 0, w: 20, d: 28, h: 30 }, {
      front: view(rectangle(-10, 15, 10, 30), {
        points: [[-4.5, 0], [4.5, 0], [4.5, 8], [7, 10], [7, 15], [-7, 15], [-7, 10], [-4.5, 8]],
      }),
      side: view(rectangle(-8, 15, 0, 30), {
        points: [[-6, 0], [-20, 0], [-26, 10], [-28, 15], [-6, 15]],
      }),
      plan: view(rectangle(-10, -8, 10, 0), {
        points: [[-7, -8], [7, -8], [7, -21], [-7, -21]],
        arcs: { 2: { center: [0, -21], ccw: false } },
      }),
    }));
  }
  return shapes;
}
